// SPDX-License-Identifier: MIT
// Native Web Bluetooth subset for the existing DM36 CPS; no changes to codeplug bytes.
(() => {
  "use strict";
  const android = window.NativeRadio;
  const ios = window.webkit?.messageHandlers?.radioMobile;
  if (!android && !ios) return;
  const pending = new Map();
  let sequence = 0, active = null;
  const send = message => (android || ios).postMessage(android ? JSON.stringify(message) : message);
  const error = (message, name = "NetworkError") => new DOMException(message, name);
  function call(op, args = {}, timeout = 15000) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(error("Native Bluetooth operation timed out: " + op));
        if (op !== "disconnect" && op !== "export") {
          const device = active;
          device?.gatt.disconnect();
        }
      }, timeout);
      pending.set(id, {resolve, reject, timer});
      try { send({id, op, ...args}); } catch (e) {
        clearTimeout(timer); pending.delete(id); reject(e);
      }
    });
  }
  const encode = bytes => {
    let raw = "";
    for (let i = 0; i < bytes.length; i += 8192)
      raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(raw);
  };
  function receive(msg) {
    if (typeof msg === "string") msg = JSON.parse(msg);
    if (msg.event === "disconnect" && active?.id === msg.device) {
      const d = active;
      active = null; d.gatt.connected = false;
      d.dispatchEvent(new Event("gattserverdisconnected"));
      return;
    }
    if (msg.event === "data" && active?.id === msg.device && active.gatt.connected) {
      const rx = active.rx;
      const bytes = Uint8Array.from(atob(msg.data), ch => ch.charCodeAt(0));
      rx.value = new DataView(bytes.buffer);
      rx.dispatchEvent(new Event("characteristicvaluechanged"));
      return;
    }
    const p = pending.get(msg.id);
    if (!p) return;
    clearTimeout(p.timer); pending.delete(msg.id);
    if (msg.error) p.reject(error(msg.error, msg.name || "NetworkError"));
    else p.resolve(msg.result);
  }
  window.__radioMobile = {receive};
  if (android) android.onmessage = e => receive(e.data);
  function uuid(value) {
    if (typeof value === "number") return value;
    const s = String(value).toLowerCase().replace(/^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/, "$1");
    return parseInt(s.replace(/^0x/, ""), 16);
  }
  async function choose(devices) {
    if (!devices.length) throw error("No DM36 found. Enable Host port → Bluetooth, then scan again.");
    // Explicit user selection even when only one radio is found.
    return new Promise((resolve, reject) => {
      const dialog = document.createElement("dialog");
      const title = document.createElement("h2");
      const es = document.documentElement.lang === "es";
      title.textContent = es ? "Selecciona tu DM36" : "Select your DM36";
      dialog.append(title);
      Object.assign(dialog.style, {maxWidth:"min(90vw, 420px)", color:"inherit", padding:"1rem", borderRadius:"12px"});
      const finish = (device) => {
        dialog.close(); dialog.remove();
        if (device) resolve(device); else reject(error("Bluetooth selection cancelled", "NotFoundError"));
      };
      for (const d of devices) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = d.name + " · " + d.id.slice(-8);
        Object.assign(button.style, {display:"block",width:"100%",padding:"12px",margin:"8px 0"});
        button.onclick = () => finish(d);
        dialog.append(button);
      }
      const cancel = document.createElement("button");
      cancel.textContent = es ? "Cancelar" : "Cancel";
      cancel.onclick = () => finish(null); dialog.append(cancel);
      dialog.addEventListener("cancel", e => { e.preventDefault(); finish(null); });
      document.body.append(dialog); dialog.showModal();
    });
  }
  function makeDevice(info) {
    const device = new EventTarget();
    device.id = info.id;
    device.name = info.name;
    const rx = new EventTarget();
    rx.properties = {notify:true};
    rx.startNotifications = async () => {
      await call("subscribe", {device:device.id});
      return rx;
    };
    const tx = new EventTarget();
    tx.properties = {write:false,writeWithoutResponse:false};
    const write = async value => {
      const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      if (!bytes.length || bytes.length > 20) throw error("Invalid DM36 BLE packet");
      await call("write", {device:device.id,data:encode(bytes)});
    };
    tx.writeValueWithResponse = write;
    tx.writeValueWithoutResponse = write;
    device.rx = rx;
    const gatt = device.gatt = {
      connected:false,
      async connect() {
        if (active && active !== device) active.gatt.disconnect();
        active = device;
        try {
          const result = await call("connect", {device:device.id}, 20000);
          if (active !== device) throw error("BLE session ended");
          tx.properties.write = !!result.write;
          tx.properties.writeWithoutResponse = !!result.writeWithoutResponse;
          gatt.connected = true;
          return gatt;
        } catch (e) {
          gatt.disconnect(); throw e;
        }
      },
      async getPrimaryService(value) {
        if (!gatt.connected || uuid(value) !== 0xffe1) throw error("DM36 service unavailable", "NotSupportedError");
        return {
          async getCharacteristic(id) {
            if (!gatt.connected) throw error("Radio disconnected");
            if (uuid(id) === 0xffe2) return rx;
            if (uuid(id) === 0xffe3) return tx;
            throw error("DM36 characteristic unavailable", "NotSupportedError");
          }
        };
      },
      disconnect() {
        if (active !== device) { gatt.connected = false; return; }
        active = null;
        gatt.connected = false;
        call("disconnect", {device:device.id}, 5000).catch(() => {});
        device.dispatchEvent(new Event("gattserverdisconnected"));
      }
    };
    return device;
  }
  // The upstream BluetoothStream retains its bounded queue, pacing and verification.
  Object.defineProperty(navigator, "bluetooth", {configurable:true, value:{
    async requestDevice() {
      if (active) active.gatt.disconnect();
      const devices = await call("scan", {}, 60000);
      return makeDevice(await choose(devices));
    }
  }});
  // WKWebView's blob downloads are exported via the system share sheet.
  if (ios) {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() {
      if (!this.href.startsWith("blob:") || !this.hasAttribute("download")) return click.apply(this, arguments);
      const name = this.download || "codeplug.bin";
      fetch(this.href).then(r => r.arrayBuffer()).then(buffer => {
        if (buffer.byteLength > 32 * 1024 * 1024) throw error("Export exceeds 32 MiB");
        return call("export",{name,data:encode(new Uint8Array(buffer))},120000);
      }).catch(e => alert(e.message));
    };
  }
})();