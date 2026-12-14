// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Link, frame, parseFrames } from "../static/js/flasher/link.js";
import { hasSatelliteTle, preferredFirmwarePreset, SATELLITE_PRESET } from "../static/js/flasher/custommodes.js";
import { pushSatelliteBundle } from "../static/js/satellite-radio.js";
import { buildTleBundle, parseTleCatalog } from "../static/js/satellite-tle.js";

const catalog = parseTleCatalog(`ISS
1 25544U 98067A   26322.30200954  .00012483  00000+0  23055-3 0  9993
2 25544  51.6316 257.4339 0007387  38.9132 321.2387 15.49454822595647`);
const bundle = buildTleBundle(catalog, [25544], { now: new Date("2026-11-19T00:00:00Z") });
const dm32 = { board: "dm32", features: "FM,DMR,M17,DSTAR" };
const full = { ...dm32, variant: "full", features: dm32.features + ",SATELLITE_TLE" };

function simulatedLink(reply) {
	return new Link({
		clear() { this.buf = new Uint8Array(); },
		take(n) { this.buf = this.buf.slice(n); },
		async write(bytes) {
			const [{ cmd, seq, payload }] = parseFrames(bytes);
			assert.equal(cmd, 0x26);
			this.buf = frame(cmd | 0x80, seq, Uint8Array.from(reply(payload)));
		},
	});
}

test("VERSION explicitly disables TLE on older Full images, so no transaction is sent", async () => {
	const radio = { ...dm32, version: { off: "DIAG,SATELLITE_TLE,AIR_RAW" } };
	const link = simulatedLink(() => assert.fail("unexpected command"));
	await assert.rejects(pushSatelliteBundle(link, bundle, undefined, radio),
		{ translationKey: "tools.satellite.status.dm32_firmware" });
});

test("0x26 status 4 on INFO distinguishes missing support from unavailable storage", async () => {
	for (const [radio, reason] of [[dm32, "dm32_firmware"], [full, "storage_unavailable"], [{ board: "dm36" }, "unavailable"]]) {
		const ops = [];
		const link = simulatedLink((payload) => { ops.push([...payload]); return [4]; });
		await assert.rejects(pushSatelliteBundle(link, bundle, undefined, radio),
			(error) => error.translationKey === "tools.satellite.status." + reason && error.cause.status === 4);
		assert.deepEqual(ops, [[0]]);
	}
});

test("busy INFO stays a transport error and a failed data write aborts its transaction", async () => {
	await assert.rejects(pushSatelliteBundle(simulatedLink(() => [3]), bundle, undefined, dm32), { status: 3 });
	const ops = [];
	const link = simulatedLink((payload) => {
		ops.push(payload[0]);
		switch (payload[0]) {
		case 0: return [0, 7, 10, 0, 0, 0];
		case 9: return [0, 123, 0];
		case 3: return [4];
		case 5: assert.deepEqual([...payload], [5, 123, 0]); return [0];
		default: assert.fail("unexpected command");
		}
	});
	await assert.rejects(pushSatelliteBundle(link, bundle, undefined, full),
		(error) => error.status === 4 && !error.translationKey);
	assert.deepEqual(ops, [0, 9, 3, 5]);
});

test("TLE-enabled Full updates keep TLE even when Phase 2 is the default", () => {
	const lean = { board: "dm32", variant: SATELLITE_PRESET, features: ["SATELLITE_TLE"] };
	const phase2 = { ...dm32, variant: "p25-phase2", features: "P25_PHASE2" };
	const releases = [phase2, full, lean];
	assert.ok(hasSatelliteTle(lean));
	assert.ok(hasSatelliteTle(full));
	assert.equal(hasSatelliteTle({ ...full, off: "SATELLITE_TLE" }), false);
	assert.equal(hasSatelliteTle(phase2), false);
	assert.equal(preferredFirmwarePreset(releases, "dm32"), "p25-phase2");
	for (const preset of ["custom", "full"])
		assert.equal(preferredFirmwarePreset(releases, "dm32", preset, full.features), "full");
	assert.equal(preferredFirmwarePreset(releases, "dm32", lean.variant, lean.features), lean.variant);
});

test("both updater pages explain unavailable TLE and link to their own flasher", () => {
	for (const lang of ["", "en/"]) {
		const page = readFileSync(new URL("../" + lang + "satellite/index.html", import.meta.url), "utf8");
		const t = JSON.parse(page.match(/id="i18n">([^<]+)<\/script>/)[1]);
		for (const key of ["dm32_firmware", "storage_unavailable", "unavailable"])
			assert.ok(t["tools.satellite.status." + key].includes("TLE"));
		assert.match(page, /href="\.\.\/flash\/"/);
		const flash = readFileSync(new URL("../" + lang + "flash/index.html", import.meta.url), "utf8");
		const strings = JSON.parse(flash.match(/id="i18n">([^<]+)<\/script>/)[1]);
		assert.match(strings["flash.preset." + SATELLITE_PRESET], /Satellite TLE/);
		assert.match(strings["flash.tle.lean"], /M17.*D-STAR/);
	}
});

test("Full v7 pushes TLE blocks, commits and verifies both readbacks", async () => {
	const steps = [];
	const ops = [];
	const data = [];
	let profiles;
	const link = simulatedLink((payload) => {
		ops.push(payload[0]);
		const request = Buffer.from(payload);
		switch (payload[0]) {
		case 0: return [0, 7, 10, 0, 0, 0];
		case 9: return [0, 42, 0];
		case 3: {
			assert.equal(request.readUInt16LE(1), 42);
			assert.equal(request.readUInt16LE(3), data.length);
			assert.ok(payload.length <= 64);
			data.push(...payload.slice(5));
			const offset = Buffer.alloc(2);
			offset.writeUInt16LE(data.length);
			return [0, ...offset];
		}
		case 12:
			assert.deepEqual([...payload.slice(1, 6)], [42, 0, 1, 0, 1]);
			profiles = payload.slice(6);
			return [0];
		case 4:
			assert.equal(Buffer.from(data).readUInt32LE(), 25544);
			assert.equal(profiles.length, 14);
			return [0];
		case 1: {
			const list = Buffer.alloc(8);
			list.writeUInt32LE(25544, 0);
			list.writeUInt32LE(1794986093, 4); // TLE epoch 26322.30200954, whole UTC seconds
			return [0, 1, ...list];
		}
		case 11: return [0, 1, ...profiles];
		default: assert.fail("unexpected command");
		}
	});
	await pushSatelliteBundle(link, bundle, (step) => steps.push(step), full);
	assert.deepEqual(ops, [0, 9, 3, 3, 3, 12, 4, 1, 11]);
	assert.deepEqual(steps, ["writing", "committing", "verifying", "done"]);
});
