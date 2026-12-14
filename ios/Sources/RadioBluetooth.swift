// SPDX-License-Identifier: MIT
// Native ET25 BLE bridge for the shared codeplug editor. Only the DM36 CPS GATT service is exposed.
import Foundation
import CoreBluetooth

final class RadioBluetooth: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    private let serviceID = CBUUID(string: "FFE1")
    private let notifyID = CBUUID(string: "FFE2")
    private let writeID = CBUUID(string: "FFE3")
    private let emit: ([String: Any]) -> Void
    private var manager: CBCentralManager?
    private var devices: [UUID: CBPeripheral] = [:]
    private var names: [UUID: String] = [:]
    private var scanCall: Int?
    private var scanning = false
    private var radio: CBPeripheral?
    private var rx: CBCharacteristic?
    private var tx: CBCharacteristic?
    private var subscribed = false
    private var pending: (id: Int, op: String)?
    private var unsent: Data?

    init(emit: @escaping ([String: Any]) -> Void) {
        self.emit = emit
        super.init()
    }
    private func ok(_ id: Int, _ value: Any = NSNull()) { emit(["id": id, "result": value]) }
    private func bad(_ id: Int, _ reason: String) { emit(["id": id, "error": reason]) }

    private func begin(_ id: Int, _ op: String, timeout: TimeInterval = 10) -> Bool {
        guard pending == nil else { bad(id, "Another BLE operation is running."); return false }
        pending = (id, op)
        DispatchQueue.main.asyncAfter(deadline: .now() + timeout) { [weak self] in
            guard let self = self, self.pending?.id == id else { return }
            self.fail("\(op) timed out. Reconnect and read the codeplug again.")
        }
        return true
    }
    private func finish(_ op: String, _ result: Any = NSNull()) {
        guard let call = pending, call.op == op else { return }
        pending = nil
        ok(call.id, result)
    }

    func handle(_ message: [String: Any]) {
        guard let id = message["id"] as? Int, let op = message["op"] as? String else { return }
        let device = message["device"] as? String
        switch op {
        case "scan":
            guard scanCall == nil, radio == nil else { bad(id, "Disconnect the current radio first."); return }
            scanCall = id
            devices.removeAll(); names.removeAll()
            if manager == nil { manager = CBCentralManager(delegate: self, queue: .main) }
            else { scanWhenReady() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 45) { [weak self] in
                guard let self = self, self.scanCall == id else { return }
                self.finishScan("Bluetooth is not ready. Check permissions and settings.")
            }
        case "connect":
            guard radio == nil, scanCall == nil, manager?.state == .poweredOn,
                  let device = device, let uuid = UUID(uuidString: device), let target = devices[uuid] else {
                bad(id, "Scan for your DM36 again."); return
            }
            guard begin(id, op, timeout: 18) else { return }
            radio = target; target.delegate = self
            manager?.connect(target)
        case "disconnect":
            if radio?.identifier.uuidString == device { fail("Radio disconnected.") }
            ok(id)
        case "subscribe":
            guard let radio = radio, radio.identifier.uuidString == device,
                  let rx = rx, radio.state == .connected else { bad(id, "Radio is not connected."); return }
            guard begin(id, op) else { return }
            radio.setNotifyValue(true, for: rx)
        case "write":
            guard subscribed, let radio = radio, radio.identifier.uuidString == device,
                  radio.state == .connected, let tx = tx,
                  let encoded = message["data"] as? String, let bytes = Data(base64Encoded: encoded),
                  (1...20).contains(bytes.count) else { bad(id, "Invalid or disconnected DM36 session."); return }
            guard begin(id, op) else { return }
            if tx.properties.contains(.write) {
                radio.writeValue(bytes, for: tx, type: .withResponse)
            } else {
                unsent = bytes
                sendWithoutResponse()
            }
        default: bad(id, "Unsupported Bluetooth operation.")
        }
    }

    private func scanWhenReady() {
        guard let manager = manager, let id = scanCall, !scanning else { return }
        switch manager.state {
        case .poweredOn:
            scanning = true
            manager.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
            DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
                guard let self = self, self.scanCall == id else { return }
                self.finishScan()
            }
        case .unknown, .resetting: break
        default: finishScan("Enable Bluetooth and allow Bluetooth access in Settings.")
        }
    }
    private func finishScan(_ error: String? = nil) {
        guard let id = scanCall else { return }
        scanCall = nil
        if scanning { manager?.stopScan() }
        scanning = false
        if let error = error { devices.removeAll(); names.removeAll(); bad(id, error); return }
        let result = names.keys.sorted { $0.uuidString < $1.uuidString }.map {
            ["id": $0.uuidString, "name": names[$0] ?? "DM36 BLE"]
        }
        ok(id, result)
    }
    private func fail(_ reason: String) {
        let old = radio
        radio = nil; rx = nil; tx = nil; subscribed = false; unsent = nil
        if let call = pending { pending = nil; bad(call.id, reason) }
        if let old = old {
            old.delegate = nil
            manager?.cancelPeripheralConnection(old)
            emit(["event": "disconnect", "device": old.identifier.uuidString])
        }
    }
    func stop() {
        finishScan("App left the foreground.")
        if radio != nil || pending != nil { fail("App left the foreground. Reconnect and read the codeplug again.") }
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state != .poweredOn && radio != nil { fail("Bluetooth is unavailable.") }
        scanWhenReady()
    }
    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                        advertisementData: [String: Any], rssi RSSI: NSNumber) {
        guard scanning else { return }
        let name = advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? peripheral.name ?? ""
        let services = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []
        guard name.hasPrefix("ET25SE_BLE") || services.contains(serviceID) else { return }
        devices[peripheral.identifier] = peripheral
        names[peripheral.identifier] = name.isEmpty ? "DM36 BLE" : name
    }
    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        guard radio === peripheral, pending?.op == "connect" else {
            central.cancelPeripheralConnection(peripheral); return
        }
        peripheral.discoverServices([serviceID])
    }
    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        if radio === peripheral { fail(error?.localizedDescription ?? "Cannot connect to DM36.") }
    }
    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        if radio === peripheral { fail(error?.localizedDescription ?? "DM36 disconnected.") }
    }
    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard radio === peripheral else { return }
        guard error == nil, let service = peripheral.services?.first(where: { $0.uuid == serviceID }) else {
            fail("The selected device has no DM36 data service."); return
        }
        peripheral.discoverCharacteristics([notifyID, writeID], for: service)
    }
    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard radio === peripheral, service.uuid == serviceID else { return }
        guard error == nil,
              let notify = service.characteristics?.first(where: { $0.uuid == notifyID }),
              let write = service.characteristics?.first(where: { $0.uuid == writeID }),
              notify.properties.contains(.notify),
              write.properties.contains(.write) || write.properties.contains(.writeWithoutResponse) else {
            fail("The selected radio does not expose compatible GATT characteristics."); return
        }
        rx = notify; tx = write
        finish("connect", ["write": write.properties.contains(.write),
                           "writeWithoutResponse": write.properties.contains(.writeWithoutResponse)])
    }
    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        guard radio === peripheral, characteristic.uuid == notifyID else { return }
        guard error == nil, characteristic.isNotifying else { fail("DM36 notifications could not be enabled."); return }
        subscribed = true
        finish("subscribe")
    }
    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard radio === peripheral, characteristic.uuid == notifyID, subscribed else { return }
        guard error == nil, let data = characteristic.value else { fail("DM36 notification error."); return }
        emit(["event": "data", "device": peripheral.identifier.uuidString, "data": data.base64EncodedString()])
    }
    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        guard radio === peripheral, characteristic.uuid == writeID else { return }
        if let error = error { fail(error.localizedDescription) }
        else { finish("write") }
    }
    private func sendWithoutResponse() {
        guard let radio = radio, let tx = tx, let data = unsent, radio.canSendWriteWithoutResponse else { return }
        unsent = nil
        radio.writeValue(data, for: tx, type: .withoutResponse)
        finish("write")
    }
    func peripheralIsReady(toSendWriteWithoutResponse peripheral: CBPeripheral) {
        if radio === peripheral { sendWithoutResponse() }
    }
}
