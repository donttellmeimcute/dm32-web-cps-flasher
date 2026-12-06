// SPDX-License-Identifier: MIT
// Copyright (c) 2026 lyra XE1POC
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const page = new URL("../codeplug/index.html", import.meta.url);
const html = readFileSync(page, "utf8");
const entry = new URL(html.match(/<script type="module" src="([^"]+\/js\/editor\/app\.js[^"]*)"/)[1], page);
const load = (path) => import(new URL(path, entry));
const { BluetoothStream, DM36_BLE, BLE_CHUNK } = await load("../codeplug/bluetooth.js");
const { CpsSerial } = await load("../codeplug/transport.js");
const { FakeCpsRadio } = await load("../codeplug/fakecps.js");
const { empty, encode, decode, newChannel } = await load("../codeplug/model.js");
const { Link } = await load("../flasher/link.js");
const { FastLink } = await load("../codeplug/fastlink.js");

class Characteristic extends EventTarget {
	constructor(properties, write) { super(); this.properties = properties; this.write = write; this.starts = 0; }
	async startNotifications() { this.starts++; return this; }
	async writeValueWithResponse(bytes) { return this.write(Uint8Array.from(bytes), "response"); }
	async writeValueWithoutResponse(bytes) { return this.write(Uint8Array.from(bytes), "no-response"); }
	notify(bytes) {
		// A browser may deliver a DataView with an offset into a larger ArrayBuffer.
		const storage = new Uint8Array(bytes.length + 7).fill(0xA7);
		storage.set(bytes, 3);
		this.value = new DataView(storage.buffer, 3, bytes.length);
		this.dispatchEvent(new Event("characteristicvaluechanged"));
	}
}

function module({ onWrite = () => {}, withResponse = true } = {}) {
	const device = new EventTarget(), writes = [], queries = [];
	const rx = new Characteristic({ notify: true });
	const tx = new Characteristic({ write: withResponse, writeWithoutResponse: true }, async (bytes, kind) => {
		writes.push({ bytes, kind });
		await onWrite(bytes, rx);
	});
	const service = { async getCharacteristic(uuid) { queries.push(uuid); return uuid === DM36_BLE.notify ? rx : tx; } };
	device.gatt = {
		connected: false, disconnects: 0,
		async connect() { this.connected = true; return this; },
		async getPrimaryService(uuid) { queries.push(uuid); assert.equal(uuid, DM36_BLE.service); return service; },
		disconnect() {
			this.disconnects++;
			if (!this.connected) return;
			this.connected = false;
			device.dispatchEvent(new Event("gattserverdisconnected"));
		},
	};
	return { device, rx, tx, writes, queries };
}

test("connects to the measured service and receives arbitrary binary notifications with DataView offsets", async (t) => {
	const m = module();
	const s = await BluetoothStream.open(m.device, { writeGap: 0 });
	t.after(() => s.close());
	assert.deepEqual(m.queries, [0xFFE1, 0xFFE2, 0xFFE3]);
	assert.equal(m.rx.starts, 1);
	const expected = Uint8Array.from({ length: 256 }, (_, i) => i);
	for (let offset = 0; offset < expected.length; offset += 13) m.rx.notify(expected.subarray(offset, offset + 13));
	assert.deepEqual(s.buf, expected);
	assert.deepEqual(s.take(7), expected.subarray(0, 7));
	assert.deepEqual(s.buf, expected.subarray(7));
	assert.equal(s.received, expected.length);
	assert.deepEqual(s.first, expected.subarray(0, 16));
});

test("serializes concurrent writes in bounded chunks and preserves the submitted bytes", async (t) => {
	let active = 0, peak = 0;
	const m = module({ onWrite: async () => { active++; peak = Math.max(peak, active); await new Promise(r => setTimeout(r, 1)); active--; } });
	const s = await BluetoothStream.open(m.device, { writeGap: 0 });
	t.after(() => s.close());
	const first = Uint8Array.from({ length: 67 }, (_, i) => i), original = first.slice();
	const one = s.write(first), two = s.write(Uint8Array.of(0xC0, 0xDB, 0x7E, 0, 13, 10));
	first.fill(255);
	await Promise.all([one, two]);
	assert.equal(peak, 1);
	assert.ok(m.writes.every(w => w.bytes.length <= BLE_CHUNK && w.kind === "response"));
	assert.deepEqual(Uint8Array.from(m.writes.flatMap(w => [...w.bytes])), Uint8Array.of(...original, 0xC0, 0xDB, 0x7E, 0, 13, 10));
	assert.equal(s.queued, 0);
});

test("uses writes without response only when the characteristic requires them", async (t) => {
	const m = module({ withResponse: false });
	const s = await BluetoothStream.open(m.device, { writeGap: 0 });
	t.after(() => s.close());
	await s.write(Uint8Array.of(1, 2));
	assert.equal(m.writes[0].kind, "no-response");
});

test("disconnect aborts an in-flight write, discards queued work, and releases waiting protocol clients", async (t) => {
	let entered;
	const began = new Promise(resolve => { entered = resolve; });
	const m = module({ onWrite: () => { entered(); return new Promise(() => {}); } });
	const s = await BluetoothStream.open(m.device, { writeGap: 0 });
	t.after(() => s.close());
	const writing = assert.rejects(s.write(new Uint8Array(65)), { name: "NetworkError" });
	const queued = assert.rejects(s.write(Uint8Array.of(2)), { name: "NetworkError" });
	const waiting = assert.rejects(new Link(s).waitFor(() => undefined), { name: "NetworkError" });
	await began;
	m.rx.notify(Uint8Array.of(42));
	m.device.gatt.disconnect();
	await Promise.all([writing, queued, waiting]);
	assert.equal(s.lost, true);
	assert.equal(s.buf.length, 0);
	assert.equal(m.writes.length, 1);
	await assert.rejects(s.write(Uint8Array.of(3)), { name: "NetworkError" });
	m.rx.notify(Uint8Array.of(99));
	assert.equal(s.buf.length, 0);
});

test("an uncertain GATT failure is not retried and a hung write times out", async (t) => {
	for (const mode of ["reject", "hang"]) {
		const m = module({ onWrite: () => mode === "reject" ? Promise.reject(new DOMException("failed", "NetworkError")) : new Promise(() => {}) });
		const s = await BluetoothStream.open(m.device, { operationTimeout: 15, writeGap: 0 });
		t.after(() => s.close());
		await assert.rejects(s.write(new Uint8Array(60)), { name: "NetworkError" });
		assert.equal(s.lost, true);
		assert.equal(m.writes.length, 1);
		assert.equal(m.device.gatt.connected, false);
	}
});

test("connection or notification setup failure closes the GATT connection", async () => {
	for (const missing of [false, true]) {
		const m = module();
		if (missing) m.device.gatt.getPrimaryService = async () => { throw new DOMException("service missing", "NotFoundError"); };
		else m.rx.startNotifications = async () => { throw new DOMException("subscribe failed", "NetworkError"); };
		await assert.rejects(BluetoothStream.open(m.device), { name: missing ? "NotSupportedError" : "NetworkError" });
		assert.equal(m.device.gatt.connected, false);
		assert.ok(m.device.gatt.disconnects > 0);
	}
});

test("receive overflow ends the stream instead of delivering truncated data", async (t) => {
	const m = module();
	const s = await BluetoothStream.open(m.device, { writeGap: 0 });
	t.after(() => s.close());
	m.rx.notify(new Uint8Array(65537));
	assert.equal(s.lost, true);
	assert.equal(s.buf.length, 0);
});

function cpsModule(radio) {
	let input = new Uint8Array();
	return module({ onWrite: (bytes, rx) => {
		input = Uint8Array.of(...input, ...bytes);
		for (;;) {
			let length = Infinity;
			if (input[0] === 0xA5 && input.length >= 6) length = 8 + input[4] + (input[5] << 8);
			else if (input[0] === 0x52) length = 8;
			else if (input[0] === 0x43) length = 2;
			else if (input[0] === 0x58 && input.length >= 2) {
				if (input[1] === 1) length = 5;
				else if (input[1] === 3) length = 2;
				else if (input[1] === 2 && input.length >= 8) length = 8 + (input[6] << 8) + input[7];
			}
			if (input.length < length) break;
			const reply = radio.answer(input.subarray(0, length));
			input = input.slice(length);
			for (let off = 0; off < reply.length; off += 17) rx.notify(reply.subarray(off, off + 17));
		}
	} });
}

test("DM36 codeplug read, changed-sector write, verification and reload work through fragmented GATT", async (t) => {
	const { radios } = JSON.parse(readFileSync(new URL("../data/radios.json", import.meta.url)));
	const model = empty();
	model.channels.push(newChannel({ number: 1, name: "Simplex", rxHz: 146520000, txHz: 146520000 }));
	const radio = new FakeCpsRadio({ board: "Baofeng DM-36", base: 0x700000, end: 0xE00000, image: encode(model).bytes, radioInfo: true });
	const m = cpsModule(radio), s = await BluetoothStream.open(m.device, { writeGap: 0 });
	const transport = new CpsSerial(s);
	t.after(() => transport.close());
	assert.equal((await transport.identify(radios)).radio.id, "dm36");
	assert.equal(transport.id, "cps-bluetooth");
	assert.equal(transport.chunk, 512);
	const before = await transport.read({ iddb: false });
	const modified = decode(before);
	assert.equal(modified.channels[0].name, "Simplex");
	modified.channels[0].name = "Bluetooth";
	const want = encode(modified);
	const written = await transport.write(want, before);
	await transport.verify(want, written.plan);
	await transport.finish();
	assert.equal(decode(await transport.read({ iddb: false })).channels[0].name, "Bluetooth");
	assert.ok(radio.commits > 0);
	assert.equal(radio.reloads, 1);
	assert.ok(m.writes.every(w => w.bytes.length <= BLE_CHUNK));
});

test("Bluetooth identification refuses another model", async (t) => {
	const { radios } = JSON.parse(readFileSync(new URL("../data/radios.json", import.meta.url)));
	const m = cpsModule(new FakeCpsRadio({ board: "DM-32UV", image: encode(empty()).bytes }));
	const transport = new CpsSerial(await BluetoothStream.open(m.device, { writeGap: 0 }));
	t.after(() => transport.close());
	await assert.rejects(transport.identify(radios), { code: "bluetooth_radio" });
});

test("fast CPS sends one DATA request at a time over Bluetooth", async () => {
	const link = new FastLink({ s: { transport: "bluetooth" } });
	const windows = [];
	link.op = async () => new Uint8Array();
	link.data = async (_, window) => { windows.push(window); return true; };
	await link.write(0, Uint8Array.from({ length: 4096 }, (_, i) => i & 255));
	assert.deepEqual(windows, [1]);
});
