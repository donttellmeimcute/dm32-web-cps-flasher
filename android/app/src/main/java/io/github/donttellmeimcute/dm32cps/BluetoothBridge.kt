// SPDX-License-Identifier: MIT
// DM36 ET25 BLE CPS, limited to FFE1 / FFE2 / FFE3. No automatic reconnect or write retries.
package io.github.donttellmeimcute.dm32cps

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.*
import android.bluetooth.le.*
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

private fun uuid(short: String) = UUID.fromString("0000$short-0000-1000-8000-00805f9b34fb")
private val serviceId = uuid("ffe1")
private val rxId = uuid("ffe2")
private val txId = uuid("ffe3")
private val cccId = uuid("2902")

@SuppressLint("MissingPermission") // checked immediately before starting a scan or a GATT operation
class BluetoothBridge(private val activity: Activity, web: WebView) {
    companion object {
        const val PERMISSION_REQUEST = 18
    }
    private val handler = Handler(Looper.getMainLooper())
    private val adapter get() = (activity.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter
    private var reply: JavaScriptReplyProxy? = null
    private var scanCall: Int? = null
    private var scanner: BluetoothLeScanner? = null
    private var scanCallback: ScanCallback? = null
    private val devices = linkedMapOf<String, Pair<BluetoothDevice, String>>()
    private var gatt: BluetoothGatt? = null
    private var selected: String? = null
    private var rx: BluetoothGattCharacteristic? = null
    private var tx: BluetoothGattCharacteristic? = null
    private var subscribed = false
    private var pending: Pair<Int, String>? = null
    private var closed = false

    init {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) &&
            WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            val origins = setOf("https://appassets.androidplatform.net")
            WebViewCompat.addWebMessageListener(web, "NativeRadio", origins) { _, message, _, main, proxy ->
                if (main && !closed) {
                    reply = proxy
                    runCatching { handle(JSONObject(message.data ?: "")) }
                }
            }
            val script = activity.assets.open("site/mobile/native-bluetooth.js").bufferedReader().use { it.readText() }
            WebViewCompat.addDocumentStartJavaScript(web, script, origins)
        }
    }

    private fun send(msg: JSONObject) { runCatching { reply?.postMessage(msg.toString()) } }
    private fun ok(id: Int, value: Any = JSONObject.NULL) = send(JSONObject().put("id", id).put("result", value))
    private fun bad(id: Int, reason: String) = send(JSONObject().put("id", id).put("error", reason))
    private fun fail(reason: String) {
        val device = selected
        val old = gatt
        gatt = null; selected = null; rx = null; tx = null; subscribed = false
        pending?.let { bad(it.first, reason) }
        pending = null
        runCatching { old?.disconnect() }
        runCatching { old?.close() }
        if (device != null) send(JSONObject().put("event", "disconnect").put("device", device))
    }
    private fun begin(id: Int, op: String, timeout: Long = 10000) {
        check(pending == null) { "A Bluetooth operation is already in progress." }
        pending = id to op
        handler.postDelayed({ if (pending == (id to op)) fail("$op timed out. Reconnect and read the codeplug again.") }, timeout)
    }
    private fun finish(op: String, value: Any = JSONObject.NULL) {
        val call = pending ?: return
        if (call.second != op) return
        pending = null
        ok(call.first, value)
    }
    private fun permissions(): Array<String> = if (Build.VERSION.SDK_INT >= 31)
        arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
    else arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)

    private fun hasPermission() = permissions().all { activity.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }

    private fun handle(m: JSONObject) {
        val id = m.optInt("id", -1)
        if (id < 1) return
        val op = m.optString("op")
        try {
            when (op) {
                "scan" -> {
                    check(scanCall == null && gatt == null) { "Disconnect the current radio first." }
                    scanCall = id
                    if (!hasPermission()) activity.requestPermissions(permissions(), PERMISSION_REQUEST)
                    else startScan()
                }
                "disconnect" -> {
                    if (selected == m.optString("device")) fail("Radio disconnected.")
                    ok(id)
                }
                else -> {
                    check(hasPermission()) { "Bluetooth permission is required." }
                    val device = m.optString("device")
                    if (op == "connect") {
                        check(gatt == null && scanCall == null) { "Disconnect the current radio first." }
                        val target = devices[device]?.first ?: error("Scan for your radio again.")
                        selected = device
                        begin(id, op, 18000)
                        gatt = target.connectGatt(activity, false, callback, BluetoothDevice.TRANSPORT_LE)
                            ?: error("Cannot connect to the selected radio.")
                    } else {
                        val link = gatt ?: error("Radio is not connected.")
                        check(selected == device) { "Bluetooth session mismatch." }
                        when (op) {
                            "subscribe" -> {
                                val characteristic = rx ?: error("DM36 notify characteristic not found.")
                                val descriptor = characteristic.getDescriptor(cccId) ?: error("Notification descriptor not found.")
                                begin(id, op)
                                check(link.setCharacteristicNotification(characteristic, true)) { "Cannot enable notifications." }
                                val value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                                val sent = if (Build.VERSION.SDK_INT >= 33)
                                    link.writeDescriptor(descriptor, value) == BluetoothStatusCodes.SUCCESS
                                else {
                                    @Suppress("DEPRECATION")
                                    descriptor.value = value
                                    @Suppress("DEPRECATION")
                                    link.writeDescriptor(descriptor)
                                }
                                check(sent) { "Cannot subscribe to DM36 data." }
                            }
                            "write" -> {
                                check(subscribed) { "DM36 notifications are not enabled." }
                                val characteristic = tx ?: error("DM36 write characteristic not found.")
                                val bytes = Base64.decode(m.getString("data"), Base64.DEFAULT)
                                check(bytes.size in 1..20) { "Invalid DM36 BLE packet." }
                                val type = if (characteristic.properties and BluetoothGattCharacteristic.PROPERTY_WRITE != 0)
                                    BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT else BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
                                begin(id, op)
                                val sent = if (Build.VERSION.SDK_INT >= 33)
                                    link.writeCharacteristic(characteristic, bytes, type) == BluetoothStatusCodes.SUCCESS
                                else {
                                    @Suppress("DEPRECATION")
                                    characteristic.value = bytes
                                    characteristic.writeType = type
                                    @Suppress("DEPRECATION")
                                    link.writeCharacteristic(characteristic)
                                }
                                check(sent) { "DM36 rejected a GATT write." }
                            }
                            else -> error("Unsupported native Bluetooth operation.")
                        }
                    }
                }
            }
        } catch (e: Exception) {
            val reason = e.message ?: "Bluetooth operation failed."
            if (scanCall == id) finishScan(reason)
            else if (pending?.first == id) fail(reason)
            else bad(id, reason)
        }
    }

    fun onPermissionResult() {
        if (scanCall == null) return
        if (!hasPermission()) finishScan("Bluetooth permission denied.")
        else startScan()
    }

    private fun startScan() {
        try {
            val id = scanCall ?: return
            val bt = adapter ?: error("This device does not have Bluetooth.")
            check(bt.isEnabled) { "Enable Bluetooth in Android settings." }
            val ble = bt.bluetoothLeScanner ?: error("Bluetooth LE scanning is unavailable.")
            scanner = ble
            devices.clear()
            val listener = object : ScanCallback() {
                override fun onScanResult(type: Int, result: ScanResult) {
                    handler.post {
                        if (scanCall != id) return@post
                        val name = result.scanRecord?.deviceName ?: runCatching { result.device.name }.getOrNull() ?: ""
                        val service = result.scanRecord?.serviceUuids?.any { it.uuid == serviceId } == true
                        if (name.startsWith("ET25SE_BLE") || service)
                            devices[result.device.address] = result.device to name.ifBlank { "DM36 BLE" }
                    }
                }
                override fun onScanFailed(code: Int) { handler.post { if (scanCall == id) finishScan("BLE scan failed ($code).") } }
            }
            scanCallback = listener
            ble.startScan(emptyList(), ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), listener)
            handler.postDelayed({ if (scanCall == id) finishScan() }, 5000)
        } catch (e: Exception) { finishScan(e.message ?: "Cannot scan for DM36.") }
    }

    private fun finishScan(reason: String? = null) {
        val id = scanCall ?: return
        scanCall = null
        runCatching { scanCallback?.let { scanner?.stopScan(it) } }
        scanner = null; scanCallback = null
        if (reason != null) { devices.clear(); bad(id, reason); return }
        val result = JSONArray()
        for ((address, entry) in devices) result.put(JSONObject().put("id", address).put("name", entry.second))
        ok(id, result)
    }

    private val callback = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(link: BluetoothGatt, status: Int, state: Int) {
            handler.post {
                if (gatt !== link) { runCatching { link.close() }; return@post }
                if (status != BluetoothGatt.GATT_SUCCESS || state == BluetoothProfile.STATE_DISCONNECTED)
                    fail("Bluetooth disconnected ($status).")
                else if (state == BluetoothProfile.STATE_CONNECTED &&
                    !runCatching { link.discoverServices() }.getOrDefault(false))
                    fail("Cannot discover DM36 services.")
            }
        }
        override fun onServicesDiscovered(link: BluetoothGatt, status: Int) {
            handler.post {
                if (gatt !== link) return@post
                val service = link.getService(serviceId)
                rx = service?.getCharacteristic(rxId)
                tx = service?.getCharacteristic(txId)
                val notify = rx?.properties?.and(BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0 && rx != null
                val props = tx?.properties ?: 0
                val withResponse = props and BluetoothGattCharacteristic.PROPERTY_WRITE != 0
                val withoutResponse = props and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE != 0
                if (status != BluetoothGatt.GATT_SUCCESS || !notify || (!withResponse && !withoutResponse))
                    fail("This device does not expose the compatible DM36 GATT service.")
                else finish("connect", JSONObject().put("write", withResponse).put("writeWithoutResponse", withoutResponse))
            }
        }
        override fun onDescriptorWrite(link: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
            handler.post {
                if (gatt !== link || descriptor.uuid != cccId || descriptor.characteristic.uuid != rxId) return@post
                if (status != BluetoothGatt.GATT_SUCCESS) fail("Cannot enable DM36 notifications.")
                else { subscribed = true; finish("subscribe") }
            }
        }
        override fun onCharacteristicWrite(link: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) {
            handler.post {
                if (gatt !== link || characteristic.uuid != txId) return@post
                if (status != BluetoothGatt.GATT_SUCCESS) fail("DM36 GATT write failed ($status).")
                else finish("write")
            }
        }
        private fun data(link: BluetoothGatt, characteristic: BluetoothGattCharacteristic, bytes: ByteArray) {
            handler.post {
                val id = selected ?: return@post
                if (gatt !== link || characteristic.uuid != rxId || !subscribed) return@post
                send(JSONObject().put("event", "data").put("device", id).put("data", Base64.encodeToString(bytes, Base64.NO_WRAP)))
            }
        }
        @Deprecated("API < 33")
        override fun onCharacteristicChanged(link: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
            @Suppress("DEPRECATION")
            data(link, characteristic, characteristic.value?.copyOf() ?: return)
        }
        override fun onCharacteristicChanged(link: BluetoothGatt, characteristic: BluetoothGattCharacteristic, value: ByteArray) {
            data(link, characteristic, value.copyOf())
        }
    }

    fun stop() {
        finishScan("The app left the foreground.")
        if (gatt != null || pending != null) fail("The app left the foreground. Reconnect and read the codeplug again.")
    }
    fun close() { stop(); closed = true; reply = null }
}
