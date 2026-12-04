// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { verify, segments } from "../static/js/flasher/manifest.js";
import { KEEP, makePlan } from "../static/js/flasher/plan.js";
import { choiceFor } from "../static/js/flasher/origversion.js";

const read = path => readFile(new URL("../" + path, import.meta.url));
const json = async path => JSON.parse(await read(path));
test("MD-9600 selector, original revision detection and codec-preserving update", async () => {
	const radio = (await json("data/radios.json")).radios.find(r => r.id === "md9600");
	assert.equal(radio.flash.backend, "anyroad-dfu");
	assert.equal(radio.flash.experimental, true);
	await read(radio.image);
	const reg = await json("data/flash-boards.json");
	const rel = (await json("data/releases.json")).releases.find(r => r.board === "md9600");
	const m = await json(rel.manifest), bin = await read(rel.image);
	const board = await verify(m, bin, reg, radio.flash.board);
	assert.equal(rel.sha256, m.image.sha256);
	assert.equal(m.codec.included, false);
	await assert.rejects(verify(m, bin, reg, "dm1701"), /refusing/);
	assert.deepEqual(["06.09","16.45","26.45","99.00"].map(v => choiceFor(board.original_version, v)),
		["V1-V3","V4","V4A/V5",null]);
	assert.ok(board.original_backup.spi > 0);
	assert.deepEqual(makePlan(board, segments(m, bin), KEEP).erase.map(s => s.index), m.sectors);
	for (const page of ["flash/index.html","en/flash/index.html"]) {
		const html = (await read(page)).toString();
		const labels = JSON.parse(html.match(/id="i18n">([^<]*)<\/script>/)[1]);
		for (const key of [...radio.flash.bootloader, "flash.md9600.notice"]) assert.ok(labels[key], key);
	}
});
