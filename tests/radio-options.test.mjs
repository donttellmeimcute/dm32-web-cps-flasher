// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../codeplug/index.html",import.meta.url),"utf8");
const base = new URL("../"+html.match(/static\/cps\/[a-f0-9]+\/js\//)[0],import.meta.url);
const {decode,empty,encode,newChannel,validate} = await import(new URL("codeplug/model.js",base));
const {setKind} = await import(new URL("codeplug/channelmodes.js",base));
const {channelForm} = await import(new URL("editor/views.js",base));
test("DM32 settings and four quick messages round-trip and clear", () => {
 const m = empty();
 const values = { splashSeconds:10, hideClock:true, fmBusy:true, tmoLock:true, quickMsg0:"Ontvangen", quickMsg1:"Onderweg", quickMsg2:"Ter plaatse", quickMsg3:"x".repeat(32) };
 Object.assign(m.general, values);
 const r = decode(encode(m));
 for(const [k,v] of Object.entries(values)) assert.equal(r.general[k],v);
 r.general.quickMsg0=null;
 assert.equal(decode(encode(r)).general.quickMsg0,null);
 for(const [k,v] of [["quickMsg0","x".repeat(33)],["quickMsg1","a\nb"],["splashSeconds",11]]) {
  r.general[k]=v;
  assert.ok(validate(r).some(e=>e.field===k));
 }
});
test("P25 Soft ID retains its bit through a codeplug round trip", () => {
 const m=empty(), c=newChannel({number:1,name:"P25",rxHz:145670000,txHz:145670000});
 m.channels.push(c);
 setKind(m,c,2);
 const field=channelForm(m,k=>k).find(f=>f.key==="softId");
 field.set(c,true);
 assert.equal(field.get(decode(encode(m)).channels[0]),true);
});

test("DM32 side keys round trip and merge only changed buttons unless restoring", async () => {
 const {settingsForWrite} = await import(new URL("editor/files.js",base));
 const m = empty();
 m.general.dm32SideKeys = [7,8,27,26];
 const saved = encode(m);
 const reopened = decode(saved);
 assert.deepEqual(reopened.general.dm32SideKeys,[7,8,27,26]);
 const radio = saved.bytes.slice();
 radio.set([5,6,11,12,14,15],0x7526);
 function merged() {
  const f = encode(reopened).bytes.slice();
  settingsForWrite(f,radio,reopened,{fromRadio:false});
  return [...f.slice(0x7526,0x752c)];
 }
 assert.deepEqual(merged(),[5,6,11,12,14,15]);
 reopened.general.dm32SideKeys[2]=19;
 assert.deepEqual(merged(),[5,6,19,12,14,15]);
 reopened.general.applySideKeys=true;
 assert.deepEqual(merged(),[7,8,19,26,14,15]);
});
test("RFKV accepts unique unordered tags and rejects duplicates and CRC damage", async () => {
 const {decodeArea,encodeArea,KV_ADDR}=await import(new URL("codeplug/kv.js",base));
 const b=new Uint8Array(65536).fill(255);
 const tag=key=>({key,value:Uint8Array.of(3)});
 b.set(encodeArea([tag(0x405)]),KV_ADDR);
 new DataView(b.buffer).setUint32(KV_ADDR+12,0xf000,true);
 b.set(encodeArea([tag(0x404),tag(0x402)]),0xf000);
 assert.equal(decodeArea(b).state,"valid");
 b[0xf014]^=1;
 assert.equal(decodeArea(b).state,"bad");
 for(const key of [0x405,0x100]) {
  b.set(encodeArea([tag(key)]),0xf000);
  assert.equal(decodeArea(b).state,"bad");
 }
});
test("DMR 40-bit references survive explicit protected restore without a channel deletion", async () => {
 const {settingsForWrite}=await import(new URL("editor/files.js",base));
 const {DMR_PRIV}=await import(new URL("codeplug/records.js",base));
 const {decodeArea}=await import(new URL("codeplug/kv.js",base));
 const {finishPrivacyWrite,missingReference}=await import(new URL("editor/privacy-session.js",base));
 const m=empty();
 m.keyring=[{alg:0x21,id:7,key:"AB".repeat(5),flags:0}];
 m.channels.push(newChannel({mode:"dmr",name:"Test",rxHz:438500000,txHz:430900000,dmrPrivacy:DMR_PRIV.enhanced,dmrPrivacyKey:7}));
 const saved=encode(m), model=decode(saved), radio=encode(empty()).bytes;
 const file=encode(model).bytes;
 settingsForWrite(file,radio,model,{fromRadio:false});
 assert.throws(()=>finishPrivacyWrite(file,radio,model,{}),/Key ID 7/);
 finishPrivacyWrite(file,radio,model,{restore:true,incoming:decodeArea(saved.bytes).entries});
 assert.equal(missingReference(model.channels,file),undefined);
});
