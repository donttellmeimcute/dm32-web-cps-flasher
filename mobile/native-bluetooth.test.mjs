// SPDX-License-Identifier: MIT
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";

const source = fs.readFileSync(new URL("./native-bluetooth.js", import.meta.url), "utf8");

function fixture({ios = false, cancel = false, empty = false} = {}) {
  let sendNative;
  const messages = [];
  class Element extends EventTarget {
    constructor(tag) { super(); this.tag = tag; this.children = []; this.style = {}; }
    append(...children) { this.children.push(...children); }
    remove() {}
    close() {}
    showModal() {
      queueMicrotask(() => {
        const buttons = this.children.filter(n => n.tag === "button");
        buttons[cancel ? buttons.length - 1 : 0].onclick();
      });
    }
  }
  const document = {documentElement:{lang:"en"},body:new Element("body"),
    createElement:tag=>new Element(tag)};
  class Anchor {
    click() { throw new Error("unexpected ordinary click"); }
    hasAttribute(k) { return k === "download"; }
  }
  const window = {};
  const navigator = {};
  const respond = msg => queueMicrotask(() => sendNative(msg));
  const native = raw => {
    const m = typeof raw === "string" ? JSON.parse(raw) : raw;
    messages.push(m);
    const result = m.op === "scan" ? (empty ? [] : [{id:"test-01",name:"ET25SE_BLE"}]) :
      m.op === "connect" ? {write:true,writeWithoutResponse:true} : null;
    respond({id:m.id,result});
  };
  if (ios) {
    window.webkit = {messageHandlers:{radioMobile:{postMessage:native}}};
    sendNative = m => window.__radioMobile.receive(m);
  } else {
    window.NativeRadio = {postMessage:native};
    sendNative = m => window.NativeRadio.onmessage({data:JSON.stringify(m)});
  }
  const context = {window,navigator,document,HTMLAnchorElement:Anchor,
    EventTarget,Event,DOMException,Uint8Array,DataView,ArrayBuffer,btoa,atob,
    setTimeout,clearTimeout,queueMicrotask,alert:()=>{}};
  vm.runInNewContext(source,context);
  return {navigator,messages,respond};
}

for (const ios of [false,true]) {
  test((ios?"iOS":"Android")+" native BLE bridge connects, subscribes, transfers and disconnects", async () => {
    const f = fixture({ios});
    const device = await f.navigator.bluetooth.requestDevice({});
    assert.equal(device.name,"ET25SE_BLE");
    const gatt = await device.gatt.connect();
    assert.equal(gatt.connected,true);
    const service = await gatt.getPrimaryService(0xffe1);
    const rx = await service.getCharacteristic(0xffe2);
    const tx = await service.getCharacteristic(0xffe3);
    assert.equal(tx.properties.write,true);
    await rx.startNotifications();
    const notify = new Promise(resolve => rx.addEventListener("characteristicvaluechanged",e=>resolve(e.target.value),{once:true}));
    f.respond({event:"data",device:device.id,data:"AQID"});
    assert.deepEqual(Array.from(new Uint8Array((await notify).buffer)),[1,2,3]);
    await tx.writeValueWithResponse(Uint8Array.of(4,5,6));
    assert.equal(f.messages.find(m=>m.op==="write").data,"BAUG");
    await assert.rejects(tx.writeValueWithResponse(new Uint8Array(21)),/Invalid DM36 BLE packet/);
    await assert.rejects(service.getCharacteristic(0xffe4),/unavailable/);
    const lost = new Promise(resolve=>device.addEventListener("gattserverdisconnected",resolve,{once:true}));
    f.respond({event:"disconnect",device:device.id});
    await lost;
    assert.equal(gatt.connected,false);
  });
}
test("selection is explicit and cancellable", async () => {
  const f=fixture({cancel:true});
  await assert.rejects(f.navigator.bluetooth.requestDevice({}), {name:"NotFoundError"});
  assert.equal(f.messages.some(m=>m.op==="connect"),false);
});
test("empty BLE scan reports a useful error", async () => {
  const f=fixture({empty:true});
  await assert.rejects(f.navigator.bluetooth.requestDevice({}), /No DM36 found/);
});
