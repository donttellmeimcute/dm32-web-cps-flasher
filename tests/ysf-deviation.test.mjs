// SPDX-License-Identifier: MIT
import { test } from "node:test";
import assert from "node:assert/strict";
import { empty, encode, decode } from "../static/js/codeplug/model.js";
import { importTable, exportTable, parse } from "../static/js/codeplug/csv.js";
import { channelForm } from "../static/js/editor/views.js";
import { ysfKind } from "../static/js/codeplug/mode_ysf.js";

const formats = ["V/D-1", "Data FR", "DN", "VW"];

test("YSF imports old flags and writes the deviation for each data type", () => {
	assert.equal(ysfKind.decode(new Uint8Array()).narrow, true);
	for (const dt of formats.keys()) {
		const narrow = dt !== 3;
		for (const flags of [dt, dt | 4]) {
			const raw = Uint8Array.of(flags | 0x80);
			const p = ysfKind.decode(raw);
			assert.equal(p.dt, dt);
			assert.equal(p.narrow, narrow);
			assert.equal(ysfKind.encode(p, raw)[0], 0x80 | dt | (narrow ? 4 : 0));
		}
	}
});

test("CSV import and channel editor derive deviation when the data type changes", () => {
	const m = empty();
	const csv = "Name,Mode,RX Frequency,YSF DT,Deviation,TX DG-ID\nFusion,YSF,435.000,DN,Wide,7\n";
	assert.deepEqual(importTable(m, csv, "channels").problems, []);
	const ch = m.channels[0];
	assert.equal(ch.params.narrow, true);
	const fields = channelForm(m, key => key, { features: "YSF" });
	assert.ok(!fields.some(f => f.key === "k6.narrow"));
	const dtField = fields.find(f => f.key === "k6.dt");
	for (const dt of [3, 0, 1, 2]) {
		dtField.set(ch, dt);
		const narrow = dt !== 3;
		assert.equal(ch.params.narrow, narrow);
		const [header, row] = parse(exportTable(m, "channels"));
		assert.equal(row[header.indexOf("Deviation")], narrow ? "Narrow" : "Wide");
		const saved = decode(encode(m)).channels[0];
		assert.equal(saved.params.dt, dt);
		assert.equal(saved.params.narrow, narrow);
		assert.equal(saved.params.txDgid, 7);
	}
});
