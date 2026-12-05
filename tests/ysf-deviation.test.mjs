// SPDX-License-Identifier: MIT
import { test } from "node:test";
import assert from "node:assert/strict";
import { empty, encode, decode } from "../static/js/codeplug/model.js";
import { importTable, exportTable, parse } from "../static/js/codeplug/csv.js";
import { channelForm } from "../static/js/editor/views.js";
import { ysfKind } from "../static/js/codeplug/mode_ysf.js";

const formats = ["V/D-1", "Data FR", "DN", "VW"];

test("All YSF formats clear the legacy low-deviation flag", () => {
	assert.equal(ysfKind.decode(new Uint8Array()).narrow, false);
	for (const dt of formats.keys()) {
		for (const flags of [dt, dt | 4]) {
			const raw = Uint8Array.of(flags | 0x80);
			const p = ysfKind.decode(raw);
			assert.equal(p.dt, dt);
			assert.equal(p.narrow, false);
			assert.equal(ysfKind.encode(p, raw)[0], 0x80 | dt);
		}
	}
});

test("Explicit low deviation survives CSV, channel edits and a binary round trip", () => {
	const m = empty();
	const csv = "Name,Mode,RX Frequency,YSF DT,Deviation,TX DG-ID\nFusion,YSF,435.000,DN,Narrow,7\n";
	assert.deepEqual(importTable(m, csv, "channels").problems, []);
	const ch = m.channels[0];
	assert.equal(ch.params.narrow, true);
	const fields = channelForm(m, key => key, { features: "YSF" });
	assert.ok(fields.some(f => f.key === "k6.narrow"));
	const dtField = fields.find(f => f.key === "k6.dt");
	for (const dt of [3, 0, 1, 2]) {
		dtField.set(ch, dt);
		assert.equal(ch.params.narrow, true);
		const [header, row] = parse(exportTable(m, "channels"));
		assert.equal(row[header.indexOf("Deviation")], "Narrow");
		const saved = decode(encode(m)).channels[0];
		assert.equal(saved.params.dt, dt);
		assert.equal(saved.params.narrow, true);
		assert.equal(saved.params.txDgid, 7);
	}
});
