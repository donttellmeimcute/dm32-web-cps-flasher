// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { verify, segments } from "../static/js/flasher/manifest.js";
import { KEEP, makePlan } from "../static/js/flasher/plan.js";
import { languages, localizedRelease, matchesLanguage } from "../static/js/flasher/languages.js";
import { preferredFirmwarePreset } from "../static/js/flasher/custommodes.js";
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
	for (const code of Object.keys(languages)) {
		const page = (code === "es" ? "" : code + "/") + "flash/index.html";
		const html = (await read(page)).toString();
		const labels = JSON.parse(html.match(/id="i18n">([^<]*)<\/script>/)[1]);
		for (const key of [...radio.flash.bootloader, "flash.md9600.notice", "flash.preset.network"]) assert.ok(labels[key], key);
		for (const mode of ["YSF", "M17", "D-STAR"]) assert.ok(labels["flash.md9600.modes"].includes(mode));
	}
});

test("MD-9600 Full and USB network presets preserve their modes and flash layout in every language", async () => {
	const { releases } = await json("data/releases.json");
	const packs = await json("data/firmware-languages.json");
	const reg = await json("data/flash-boards.json");
	const radio = (await json("data/radios.json")).radios.find(r => r.id === "md9600");
	assert.equal(preferredFirmwarePreset(releases, radio.id), "full");
	for (const variant of ["full", "network"]) {
		const base = releases.find(r => r.board === radio.id && r.variant === variant);
		const features = base.features.split(",");
		assert.deepEqual([...features].sort(), radio.config[variant]);
		for (const mode of ["FM", "DMR", "DMR_TRUNK", "P25", "P25_TRUNK", "NXDN", "AUTO_DIGITAL", "HOTSPOT", "SATELLITE_TLE"])
			assert.ok(features.includes(mode), mode);
		for (const mode of ["YSF", "M17", "DSTAR", "CW", "MDC1200", "MONITOR_SCAN"])
			assert.equal(features.includes(mode), variant === "full", mode);
		for (const mode of ["USB_NETWORK", "SFR", "HOTSPOT_SPLIT"])
			assert.equal(features.includes(mode), variant === "network", mode);
		for (const language of ["original", ...Object.keys(languages)]) {
			const release = localizedRelease(base, language, packs);
			assert.ok(release, variant + " " + language);
			const m = await json(release.manifest), bin = await read(release.image);
			assert.equal(m.image.sha256, release.sha256);
			assert.equal(m.variant, variant);
			assert.equal(m.version, base.version);
			if (variant === "full") {
				for (const mode of ["YSF", "M17", "D-STAR"]) assert.ok(bin.includes(mode), release.image + " " + mode);
			}
			assert.equal(m.codec.included, false);
			assert.deepEqual(m.codec.sectors, [10, 11]);
			assert.deepEqual(m.features.split(",").filter(f => !f.startsWith("LANG_")), features);
			if (language !== "original") assert.ok(matchesLanguage(m, release));
			const board = await verify(m, bin, reg, radio.flash.board);
			assert.deepEqual(makePlan(board, segments(m, bin), KEEP).erase.map(s => s.index), [3, 4, 5, 6, 7, 8, 9]);
		}
	}
});
