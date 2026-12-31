// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 lyra XE1POC
// From the flasher root: node tools/install_tetra.mjs DIR
// DIR/<board>/ holds the unsigned, codec-free tools/release.py output for each board.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkInstallImage } from "../static/js/flasher/iap.js";
import { verify } from "../static/js/flasher/manifest.js";
import { room } from "../static/js/flasher/tetratables.js";

const root = process.argv[2];
assert.ok(root, "Specify the directory of TETRA builds");
const registry = JSON.parse(readFileSync("data/flash-boards.json"));
Object.assign(registry.boards, JSON.parse(readFileSync("data/flash-dm36.json")).boards);
const output = "firmware/tetra";
const catalog = {}, files = new Map();
for (const board of ["dm32", "dm36", "dm1801pro", "db25d"]) {
	const dir = join(root, board);
	const manifests = readdirSync(dir).filter((name) => name.endsWith("-tetra.json"));
	assert.equal(manifests.length, 1);
	const raw = readFileSync(join(dir, manifests[0])), m = JSON.parse(raw);
	assert.match(m.git_full, /^[a-f0-9]{40}$/);
	assert.equal(m.board, board);
	assert.equal(m.version, m.git_full.slice(0, 8) + "-tetra");
	assert.equal(m.image.file, `rfoundry-${board}-${m.version}.bin`);
	assert.equal(manifests[0], m.image.file.replace(/\.bin$/, ".json"));
	assert.equal(m.variant, "full");
	assert.equal(m.codec.included, false);
	for (const feature of ["TETRA", "DMR", "P25", "NXDN", "DSTAR", "M17", "YSF", "LANG_ES"])
		assert.ok(m.features.split(",").includes(feature), board + " missing " + feature);
	const lora = board === "dm32" || board === "dm36";
	const features = new Set(m.features.split(","));
	assert.equal(features.has("LORA_TX"), lora, board + " unexpected LoRa capability");
	if (lora) {
		for (const feature of ["APRS", "APRS_AFSK", "APRS_RX"])
			assert.ok(features.has(feature), board + " missing " + feature);
	}
	const image = readFileSync(join(dir, m.image.file));
	await verify(m, image, registry, board);
	if (board === "db25d") {
		assert.equal(m.codec.profile, "db25d-018");
		const { radios } = JSON.parse(readFileSync("data/radios.json"));
		checkInstallImage(image, radios.find((r) => r.id === board).flash.first_stage);
	}
	assert.equal(room(image)?.filled, false, "missing, damaged or non-empty ETSI table space");
	const manifest = output + "/" + manifests[0], binary = output + "/" + m.image.file;
	files.set(manifest, raw);
	files.set(binary, image);
	catalog[board] = { board, variant: m.variant, version: m.version, git_full: m.git_full,
		manifest, image: binary, size: image.length, sha256: m.image.sha256, ...(lora ? { lora_aprs: true } : {}) };
}
mkdirSync(output, { recursive: true });
for (const [path, data] of files) writeFileSync(path, data);
writeFileSync("data/tetra.json", JSON.stringify(catalog, null, 2) + "\n");
