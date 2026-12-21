// SPDX-License-Identifier: MIT
// Copyright (c) 2026 lyra XE1POC
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Follow the actual editor entry, including when testing an extracted release.
const page = new URL("../codeplug/index.html", import.meta.url);
const src = readFileSync(page, "utf8").match(/<script type="module" src="([^"]+\/js\/editor\/app\.js[^"]*)"/)[1];
const load = (path) => import(new URL(path, new URL(src, page)));
const { empty, newChannel, encode, decode } = await load("../codeplug/model.js");
const { setKind, decodeTag } = await load("../codeplug/channelmodes.js");
const { offeredKinds } = await load("../codeplug/modes.js");
const { importTable, exportTable } = await load("../codeplug/csv.js");
const { shownTabs, tabColumns, newChannelOfTab } = await load("./channeltabs.js");
const { channelForm } = await load("./views.js");

test("TETRA tab and selector follow the connected build and preserve existing channels", () => {
	const m = empty(), t = (s) => s;
	for (const features of [null, "DMR,TETRA,FM", "FM,DMR", ["TETRA"]]) {
		const show = features == null || features.includes("TETRA");
		assert.equal(shownTabs(m, features).some(x => x.id === "tetra"), show);
		assert.equal(offeredKinds(m, features).filter(k => k.feature === "TETRA").length, show ? 2 : 0);
	}
	const c = newChannelOfTab(m, "tetra", { name: "Direct", rxHz: 433500000 });
	m.channels.push(c);
	assert.equal(c.kind, 12);
	const cols = tabColumns("tetra", m, t, { features: "TETRA" });
	assert.deepEqual(cols.map(x => x.key), ["number","name","mode","rxHz","rxOnly"]);
	const mode = cols.find(x => x.key === "mode");
	mode.set(c, "k13");
	assert.equal(mode.get(c), "k13");
	const rx = cols.find(x => x.key === "rxOnly");
	assert.ok(rx.readOnly(c));
	rx.set(c, false);
	assert.equal(c.tagTx, false);
	assert.ok(channelForm(m, t, { features: "TETRA" }).find(f => f.key === "rxOnly").disabled(c));
	assert.ok(shownTabs(m, "DMR").some(x => x.id === "tetra"));
});

test("TETRA TMO and DMO survive RFKV, CSV, rename and another write as RX-only", () => {
	const m = empty();
	for (const [kind, name, rxHz] of [[12, "Network", 390012500], [13, "Direct", 433500000]]) {
		const c = newChannel({ name, rxHz, txHz: 445000000 });
		m.channels.push(c);
		setKind(m, c, kind);
		Object.assign(c, { tagTx: true, rxOnly: false, baseOwn: true });
	}
	const a = decode(encode(m));
	for (const c of a.channels) {
		assert.equal(c.mode, "dmr");
		assert.equal(c.rxOnly, true);
		assert.equal(c.tagTx, false);
		assert.equal(c.txHz, c.rxHz);
		assert.equal(decodeTag(c.tagRaw).kind, c.kind);
	}
	a.channels[0].name = "New";
	const csv = exportTable(a, "channels"), b = empty();
	assert.match(csv, /TETRA TMO/);
	assert.match(csv, /TETRA DMO/);
	assert.deepEqual(importTable(b, csv, "channels").problems, []);
	assert.deepEqual(decode(encode(b)).channels.map(c => [c.name,c.kind,c.rxHz,c.rxOnly,c.tagTx]),
		[["New",12,390012500,true,false],["Direct",13,433500000,true,false]]);
});
