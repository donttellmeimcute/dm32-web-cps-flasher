// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { verify, segments } from "../static/js/flasher/manifest.js";
import { KEEP, makePlan } from "../static/js/flasher/plan.js";

const read = (path) => readFile(new URL("../" + path, import.meta.url));
const json = async (path) => JSON.parse(await read(path));

test("DM-1701 experimental release has all compatible modes and preserves its codec", async () => {
	const registry = await json("data/flash-boards.json");
	const { radios } = await json("data/radios.json");
	const { id, flash } = radios.find((radio) => radio.id === "dm1701");
	const { releases } = await json("data/releases.json");
	const release = releases.find((entry) => entry.board === id && entry.variant === "full");
	const manifest = await json(release.manifest);
	const image = await read(release.image);

	assert.equal(id, "dm1701");
	assert.equal(flash.experimental, true);
	assert.equal(flash.backend, "anyroad-dfu");
	assert.equal(manifest.codec.included, false);
	assert.equal(manifest.image.sha256, release.sha256);
	assert.equal(manifest.features, release.features);
	const modes = new Set(manifest.features.split(","));
	for (const mode of ["FM", "DMR", "P25", "NXDN", "YSF", "M17", "DSTAR", "DSTAR_TX_EQ", "APRS", "MDC1200",
		"CW", "MONITOR_SCAN", "RSSI_GRAPH", "SATELLITE_TLE", "P25_DES", "NXDN_SCRAMBLER"]) assert.ok(modes.has(mode), mode);
	assert.ok(!modes.has("AM_RX") && !modes.has("BCAST_FM"));

	const board = await verify(manifest, image, registry, flash.board);
	await assert.rejects(verify(manifest, image, registry, "mduv380"), /refusing/);
	const plan = makePlan(board, segments(manifest, image), KEEP);
	assert.deepEqual(plan.erase.map(({ index }) => index), [3, 4, 5, 6, 7, 8, 9]);
	assert.deepEqual(manifest.codec.sectors, [10, 11]);
});
