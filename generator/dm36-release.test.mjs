// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { verify } from "../static/js/flasher/manifest.js";
import { analyze, bootloaderModel, codecFromFile, decide, parseSlot, sigBytes, target } from "../static/js/flasher/c7000.js";

import { backupCodec, voiceModes } from "../static/js/flasher/c7000ui.js";
import { crc32, le32, sha256, u32le } from "../static/js/flasher/bytes.js";
import { openVendorFile } from "../static/js/flasher/vendorfile.js";
import { zip } from "../static/js/flasher/zip.js";

const data = (path) => readFile(new URL("../" + path, import.meta.url));
const json = async (path) => JSON.parse(await data(path));
const registry = await json("data/flash-boards.json");
const dm36 = await json("data/flash-dm36.json");
const radios = await json("data/radios.json");
const catalog = await json("data/releases.json");
const board = radios.radios.find((r) => r.id === "dm36");
Object.assign(registry.boards, dm36.boards);
Object.assign(registry.c7000.boards, dm36.c7000.boards);
registry.c7000.profiles.push(...dm36.c7000.profiles);
Object.assign(registry.c7000.codec_maps, dm36.c7000.codec_maps);

test("DM36 has a checked experimental image and keeps the bootloader and codec slot outside its write", async () => {
	assert.equal(board.flash.experimental, true);
	assert.equal(board.flash.update_mode, null);
	assert.equal(board.status, "testing");
	const release = catalog.releases.find((r) => r.board === board.id);
	const manifest = await json(release.manifest);
	const image = await data(release.image);
	assert.equal(manifest.codec.included, false);
	assert.equal(manifest.image.sha256, release.sha256);
	assert.equal((await verify(manifest, image, registry, "dm36")).id, "dm36");
	await assert.rejects(verify(manifest, image, registry, "dm32"), /refusing/);
	const [start, bytes] = target(registry.c7000, "dm36", image);
	assert.equal(start, 0xc000);
	assert.ok(start + bytes.length <= dm36.c7000.boards.dm36.slot[0]);
});

test("DM36 standard firmware offers Frequency Scan, Morse and Bluetooth data", async () => {
	const release = catalog.releases.find((r) => r.board === board.id && r.variant === "full");
	const manifest = await json(release.manifest);
	const enabled = new Set(release.features.split(","));
	const configured = new Set(board.config.full);
	for (const feature of ["MONITOR_SCAN", "CW", "BT_MODULE_TRANSPORT", "DSTAR_TX_EQ", "RX_EXT_ON"]) {
		assert.ok(enabled.has(feature), `release is missing ${feature}`);
		assert.ok(configured.has(feature), `DM36 flasher config is missing ${feature}`);
	}
	assert.equal(release.version, manifest.version);
	assert.equal(release.git, manifest.git.slice(0, 8));
	assert.equal(manifest.codec.included, false);
});

test("the C7000 bootloader lookup distinguishes DM36 and DM32", () => {
	const enc = new TextEncoder();
	assert.equal(bootloaderModel(registry.c7000, enc.encode("BFUV36-V1")), "dm36");
	assert.equal(bootloaderModel(registry.c7000, enc.encode("BFUV32-V2")), "dm32");
	assert.equal(bootloaderModel(registry.c7000, enc.encode("unknown")), null);
});

test("DM36 factory recovery checks the board, both byte ranges and a known mapping", async () => {
	const dump = new Uint8Array(256);
	const code = Uint8Array.of(1,2,3,4,5,6,7,8,9,10,11,12);
	const tables = Uint8Array.from({length: 72}, (_, i) => i);
	dump.set(code, 16);
	dump.set(tables, 96);
	const codeSha = await sha256(code);
	const profile = {board: "dm36", code_len: code.length, code_sha256: codeSha,
		tables_len: tables.length, tables_sha256: await sha256(tables), tables_head_crc: crc32(tables.slice(0,64))};
	const cfg = {codec_sig: [0x04030201,0x08070605], progmem_size: 256,
		boards: {dm36: {}, dm32: {}}, profiles: [profile], codec_maps: {test: {code: {sha256: codeSha}}}};
	assert.deepEqual((await backupCodec(dump,cfg,"dm36")).tables,tables);
	assert.equal(await backupCodec(null,cfg,"dm36"),null);
	assert.equal(await backupCodec(dump,cfg,"dm32"),null);
	assert.equal(await backupCodec(dump,{...cfg,codec_maps:{}}, "dm36"),null);
	// The DM-36 stock map provides addresses for both windows. Neither a
	// shared-family entry signature nor a correct tables prefix is sufficient.
	const mapped = {...cfg, progmem_base: 0x1000, codec_sig: [0, 0],
		codec_maps: {test: {board: "dm36", code: {flash: 0x1010, len: code.length, sha256: codeSha},
			table_windows: [{flash: 0x1060, len: tables.length, sha256: profile.tables_sha256}]}}};
	assert.deepEqual((await backupCodec(dump,mapped,"dm36")).code,code);
	assert.equal(await backupCodec(dump,mapped,"dm32"),null);
	const damaged = dump.slice();
	damaged[161] ^= 1;
	assert.equal(await backupCodec(damaged,mapped,"dm36"),null);
	assert.equal(await backupCodec(damaged,cfg,"dm36"),null);
	dump[24] ^= 1;
	assert.equal(await backupCodec(dump,mapped,"dm36"),null);
	assert.equal(await backupCodec(dump,cfg,"dm36"),null);
});

test("post-install voice mode list follows the selected firmware", () => {
	assert.equal(voiceModes("FM,DMR,DMR_REPLAY"), "FM, DMR");
	assert.equal(voiceModes("FM,AM_RX,DMR,P25,NXDN,YSF,DSTAR,M17"), "FM, AM (RX), DMR, P25, NXDN, YSF, D-STAR, M17");
	assert.equal(voiceModes("HOTSPOT_M17"), "");
});

test("DM36 retains factory support for NRFB.01.015, NRFB.01.020 and NRFB.01.026", () => {
	const tags = new Set(dm36.c7000.profiles.filter(p => p.board === "dm36").map(p => p.tag));
	for (const tag of [15, 20, 26]) assert.ok(tags.has(tag), `missing DM36 stock profile ${tag}`);
});

for (const stock of dm36.c7000.profiles) {
	test(`DM36 tag ${stock.tag} packs and reads back in the shipped firmware's RAM window`, async () => {
		const c = structuredClone(registry.c7000);
		const p = structuredClone(stock);
		const m = structuredClone(Object.values(dm36.c7000.codec_maps).find(map => map.code.sha256 === p.code_sha256));
		const code = new Uint8Array(p.code_len), tables = new Uint8Array(p.tables_len);
		code.set(sigBytes(c));
		for (const r of m.self_refs) code.set(le32(r.value), r.off);
		for (const r of m.table_refs) code.set(le32(r.target), r.off);
		p.code_sha256 = m.code.sha256 = await sha256(code);
		p.tables_sha256 = m.table_windows[0].sha256 = await sha256(tables);
		const expected = code.slice();
		const tabRam = p.slot_tables_ram ?? p.tables_ram;
		for (const r of m.table_refs) expected.set(le32(tabRam + r.target - p.tables_ram), r.off);
		if (p.slot_tables_ram) p.slot_code_sha256 = await sha256(expected);
		c.profiles = [p];
		c.codec_maps = { [m.profile]: m };
		const dump = new Uint8Array(c.progmem_size);
		dump.set(code, m.code.flash - c.progmem_base);
		dump.set(tables, m.table_windows[0].flash - c.progmem_base);
		const got = await backupCodec(dump, c, "dm36");
		const { slot } = await decide(c, "dm36", { flashCodec: got });
		const archive = await zip([{ name: "program-memory.bin", data: dump }]);
		const picker = await openVendorFile("factory-backup.zip", archive, { ...registry, c7000: c }, "dm36");
		assert.equal(picker.best?.path, "program-memory.bin");
		assert.equal(picker.best?.match.kind, "codec");
		const fromPicker = await decide(c, "dm36", { fileCodec: picker.best.match.codec });
		assert.deepEqual(fromPicker.slot, slot);
		assert.deepEqual(got.code, code);
		assert.deepEqual(slot.slice(c.slot_header, c.slot_header + code.length), expected);
		assert.equal(u32le(slot, 28), tabRam);
		assert.ok(tabRam >= c.boards.dm36.tables[0] && tabRam + tables.length <= c.boards.dm36.tables[1]);
		assert.equal((await parseSlot(c, "dm36", slot)).tag, p.tag);
		if (p.slot_tables_ram) {
			assert.ok(p.tables_ram + tables.length > c.boards.dm36.tables[1]);
			p.slot_code_sha256 = p.code_sha256;
			assert.equal(await parseSlot(c, "dm36", slot), null);
			await assert.rejects(decide(c, "dm36", { fileCodec: got }), /relocated codec/);
		}
	});
}

// The factory dump belongs to the radio owner and is never a repository fixture.
// DM36_NRFB_015_DUMP=/path/to/program-memory.bin node --test generator/dm36-release.test.mjs
test("DM36 NRFB.01.015 factory backup installs its own codec and survives a readback", {
	skip: !process.env.DM36_NRFB_015_DUMP && "set DM36_NRFB_015_DUMP to a local factory backup",
}, async () => {
	const program = new Uint8Array(await readFile(process.env.DM36_NRFB_015_DUMP));
	const originalSha = await sha256(program);
	const c = registry.c7000;
	assert.equal(program.length, c.boards.dm36.progmem_size);
	assert.equal(bootloaderModel(c, program), "dm36");
	const found = await analyze(program, c, "dm36");
	assert.equal(found.firmware, "stock");
	assert.equal(found.otherCodec, false);
	assert.equal(found.codec.profile.tag, 15);
	assert.equal(found.codec.codeAddr, 0xc5ca8);
	assert.equal(found.codec.tablesAddr, 0x714ac);
	assert.equal(found.codec.codeSha, "6be78673da8da146f9f495fce15b69a2f8b7345081f2822a1daf8d5493809ed8");
	const picked = await codecFromFile(program, c, "dm36");
	assert.deepEqual(picked.code, found.codec.code);
	assert.deepEqual(picked.tables, found.codec.tables);
	const install = await decide(c, "dm36", { flashCodec: found.codec });
	assert.equal(install.mode, "write");
	assert.equal(install.tag, 15);
	assert.deepEqual((await decide(c, "dm36", { fileCodec: picked })).slot, install.slot);
	assert.equal((await parseSlot(c, "dm36", install.slot)).tag, 15);
	// Exercise the exact published image's write range, without opening a device.
	const release = catalog.releases.find(r => r.board === "dm36");
	const [start, bytes] = target(c, "dm36", await data(release.image), install.slot);
	const after = program.slice();
	after.set(bytes, start);
	assert.equal(start, 0xc000);
	assert.deepEqual(after.slice(0, start), program.slice(0, start));
	const readback = await analyze(after, c, "dm36");
	assert.equal(readback.firmware, "rfoundry");
	assert.equal(readback.slot.tag, 15);
	assert.equal((await decide(c, "dm36", { slotInFlash: readback.slotBytes })).mode, "keep");
	assert.equal(await backupCodec(program, c, "dm32"), null);
	for (const at of [found.codec.codeAddr + 0x500, found.codec.tablesAddr + found.codec.tables.length - 1]) {
		const damaged = program.slice();
		damaged[at] ^= 1;
		assert.equal(await backupCodec(damaged, c, "dm36"), null);
	}
	assert.equal(await sha256(program), originalSha);
});
