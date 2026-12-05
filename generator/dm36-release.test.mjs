// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { verify } from "../static/js/flasher/manifest.js";
import { bootloaderModel, target } from "../static/js/flasher/c7000.js";

import { backupCodec, voiceModes } from "../static/js/flasher/c7000ui.js";
import { crc32, sha256 } from "../static/js/flasher/bytes.js";

const data = (path) => readFile(new URL("../" + path, import.meta.url));
const json = async (path) => JSON.parse(await data(path));
const registry = await json("data/flash-boards.json");
const dm36 = await json("data/flash-dm36.json");
const radios = await json("data/radios.json");
const catalog = await json("data/releases.json");
const board = radios.radios.find((r) => r.id === "dm36");
Object.assign(registry.boards, dm36.boards);
Object.assign(registry.c7000.boards, dm36.c7000.boards);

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
