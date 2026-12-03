// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { verify } from "../static/js/flasher/manifest.js";
import { bootloaderModel, target } from "../static/js/flasher/c7000.js";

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
