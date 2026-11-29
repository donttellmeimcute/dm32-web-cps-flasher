// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { test } from "node:test";
import { openFile, saveBytes } from "../static/js/editor/files.js";
import { decode, empty, encode, newChannel } from "../static/js/codeplug/model.js";
import { putFreq } from "../static/js/codeplug/fields.js";
import { CONTACTS, CONTACT_SIZE } from "../static/js/codeplug/records.js";
import { makeBundle } from "../static/js/flasher/backup.js";

const ascii = (text) => new TextEncoder().encode(text);

// Write the actual record bytes independently of the editor's contact encoder.
function flatCodeplug() {
	const m = empty();
	m.channels.push(newChannel({ name: "Hotspot", mode: "dmr", contact: 514, rxList: 1 }));
	m.rxLists.push({ number: 1, name: "Talkgroups", contacts: [514] });
	const b = encode(m).bytes;
	function contact(n, name, bcd, type, ts) {
		const at = CONTACTS + (n - 1) * CONTACT_SIZE;
		b.set(ascii(name), at);
		b.set([...bcd, type, 0, 0, ts], at + 16);
	}
	contact(2, "Operator", [0x00, 0x12, 0x34, 0x56], 1, 0);
	contact(514, "Worldwide", [0, 0, 0, 0x91], 0, 2);
	contact(1024, "Broadcast", [0x16, 0x77, 0x72, 0x15], 2, 1);
	return b;
}

function checkFlat(result) {
	assert.equal(result.kind, "image");
	const m = decode(result.image);
	assert.deepEqual(m.contacts.map(({ number, name, id, type, timeslot }) => [number, name, id, type, timeslot]), [
		[2, "Operator", 123456, "private", 1],
		[514, "Worldwide", 91, "group", 2],
		[1024, "Broadcast", 16777215, "all", 0],
	]);
	assert.equal(m.channels[0].contact, m.contacts[1]);
	assert.equal(m.rxLists[0].contacts[0], m.contacts[1]);
	return m;
}

// Logical OEM pages can reside anywhere in the first part of the chip.
function factoryDump(size) {
	const b = new Uint8Array(size).fill(0xff);
	const page = (physical, block) => {
		const p = b.subarray(physical, physical + 4096);
		p[4095] = block;
		return p;
	};
	const ch = page(0x1000, 0x12);
	ch.set([1, 0]);
	ch.set(ascii("OEM DMR"), 0x10);
	putFreq(ch, 0x20, 438300000);
	putFreq(ch, 0x24, 438300000);
	ch[0x28] = 0x10;
	ch[0x2f] = 0;
	page(0x2000, 0x42).set([0x21, 0x05]); // 1-based contact 517
	const index = page(0x3000, 0x0b);
	index.set([3, 0]);
	for (const i of [0, 1, 516]) index[0x10 + (i >> 3)] &= ~(1 << (i & 7));
	const first = page(0x4000, 0x44);
	function row(p, offset, name, id, type) {
		p.set(ascii(name), offset + 2);
		p.set([id & 255, (id >>> 8) & 255, id >>> 16, type], offset + 0x13);
	}
	row(first, 0, "Local TG", 9, 4);
	row(first, 24, "All stations", 0xffffff, 5);
	row(first, 48, "Deleted", 999, 3);
	row(page(0x5000, 0x47), 6 * 24, "Private", 123456, 3);
	return b;
}

test("flat .bin preserves active contact slots, names, IDs, types, TS overrides and references on reopen", async () => {
	const b = flatCodeplug();
	const model = checkFlat(await openFile("station.bin", b));
	const saved = saveBytes(encode(model));
	checkFlat(await openFile("resaved.bin", saved));
	assert.deepEqual(saved, b);
});

test("stock .bin uses the contact bitmap, later banks and the entire channel contact index", async () => {
	const b = factoryDump(0xc9000);
	const result = await openFile("stock.bin", b);
	assert.equal(result.kind, "converted");
	const expected = [["Local TG", 9, "group"], ["All stations", 16777215, "all"], ["Private", 123456, "private"]];
	for (const m of [result.model, decode(result.image)]) {
		assert.deepEqual(m.contacts.map((c) => [c.name, c.id, c.type]), expected);
		assert.equal(m.channels[0].contact, m.contacts[2]);
	}
	b[0x3fff] = 0xff; // old export without index: keep readable rows, including the later bank
	const legacy = await openFile("legacy.bin", b);
	assert.equal(legacy.model.channels[0].contact?.name, "Private");
});

test("full DM-32 dump and RadioFoundry backup open the programmed codeplug above the factory pages", async () => {
	const b = factoryDump(0x1000000);
	b.set(flatCodeplug(), 0x700000);
	checkFlat(await openFile("data-memory.bin", b));
	const radio = { board: "dm32", name: "DM-32UV" };
	const parts = [{ file: "data-memory.bin", what: "c7000-data", addr: 0, complete: true, data: b }];
	for (const kind of ["rfoundry", "stock"]) {
		const zip = await makeBundle({ radio, firmware_now: { kind } }, parts);
		const opened = await openFile("backup.zip", zip);
		if (kind === "rfoundry") checkFlat(opened);
		else assert.equal(opened.model.channels[0].contact.name, "Private");
	}
});
