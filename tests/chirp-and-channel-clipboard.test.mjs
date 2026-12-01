// SPDX-License-Identifier: MIT
// Copyright (c) 2026 lyra XE1POC

import assert from "node:assert/strict";
import { test } from "node:test";
import { detect, exportChirp, exportTable, importTable, stringify } from "../static/js/codeplug/csv.js";
import { setKind } from "../static/js/codeplug/channelmodes.js";
import { decode, empty, encode, newChannel, newContact } from "../static/js/codeplug/model.js";
import { canPasteChannels, holdChannels, planChannelPaste } from "../static/js/editor/channelclipboard.js";
import { History } from "../static/js/editor/undo.js";

const chirpHeader = ["Location", "Name", "Frequency", "Duplex", "Offset", "Tone", "rToneFreq", "cToneFreq",
	"DtcsCode", "DtcsPolarity", "RxDtcsCode", "CrossMode", "Mode", "TStep", "Skip", "Power", "Comment"];
const memory = (number, name, rx, {
	duplex = "", offset = "0.000000", tone = "", txCtcss = "88.5", rxCtcss = "100.0",
	txDcs = "023", polarity = "NN", rxDcs = "025", cross = "Tone->Tone", mode = "FM", skip = "", comment = "",
} = {}) => [number, name, rx, duplex, offset, tone, txCtcss, rxCtcss, txDcs, polarity, rxDcs, cross, mode,
	"5.00", skip, "5W", comment];

test("CHIRP imports receive and transmit frequencies, tone directions and scan flags from a standard export", () => {
	const model = empty();
	const original = newChannel({ number: 1, name: "Old", tot: 180, vox: true });
	const untouched = newChannel({ number: 230, name: "Unlisted" });
	model.channels.push(original, untouched);
	model.zones.push({ name: "Local", channels: [original, untouched] });
	const source = "\uFEFF# CHIRP channel list\r\n" + stringify([
		chirpHeader,
		memory(0, 'North, "VHF"', "146.940000", { duplex: "-", offset: "0.600000", tone: "TSQL", skip: "S" }),
		memory(1, "Cross band", "146.520000", { duplex: "split", offset: "446.006250",
			tone: "Cross", cross: "Tone->DTCS", polarity: "NR", mode: "NFM" }),
		memory(2, "RX only", "162.550000", { duplex: "off", tone: "DTCS", polarity: "RN", mode: "NFM" }),
		memory(3, "Plus offset", "438.650000", { duplex: "+", offset: "5.000000", tone: "Tone" }),
		memory(4, "Broken", "145.000000", { duplex: "split", offset: "bad" }),
	]);
	assert.equal(detect(source), "channels");
	const result = importTable(model, source);
	assert.deepEqual([result.added, result.updated, result.removed], [3, 1, 0]);
	assert.deepEqual(result.unknown, ["Power"]);
	assert.equal(result.problems[0].column, "Offset");
	assert.ok(result.problems[0].skipped);
	assert.equal(model.channels[0], original);
	assert.equal(model.channels.at(-1), untouched);
	assert.equal(model.zones[0].channels[0], original);
	assert.deepEqual(model.channels.slice(0, 4).map((c) => [c.number, c.rxHz, c.txHz, c.rxTone, c.txTone, c.bw, c.rxOnly]), [
		[1, 146940000, 146340000, "100.0", "100.0", 25, false],
		[2, 146520000, 446006250, "D025I", "88.5", 12.5, false],
		[3, 162550000, 162550000, "D023N", "D023I", 12.5, true],
		[4, 438650000, 443650000, "", "88.5", 25, false],
	]);
	assert.deepEqual([original.name, original.tot, original.vox, original.allSkip, original.zoneSkip],
		['North, "VHF"', 180, true, true, true]);

	const { text, count, skipped } = exportChirp(model);
	assert.ok(text.startsWith("Location,Name,Frequency,Duplex,Offset,"));
	assert.deepEqual([count, skipped], [5, 0]);
	const roundTrip = empty();
	assert.deepEqual(importTable(roundTrip, text).problems, []);
	const settings = (c) => [c.number, c.name, c.rxHz, c.txHz, c.txTone, c.rxTone, c.bw, c.allSkip, c.rxOnly];
	assert.deepEqual(roundTrip.channels.map(settings), model.channels.map(settings));
});

test("bad CHIRP data does not change an existing record and native CSV retains replacement behavior", () => {
	const model = empty();
	const first = newChannel({ number: 1, name: "First", txHz: 446606250, txTone: "123.0" });
	const second = newChannel({ number: 2, name: "Second" });
	model.channels.push(first, second);
	const result = importTable(model, stringify([
		chirpHeader,
		memory(1, "Oops", "145.100000", { tone: "Tone", txCtcss: "bad" }),
		memory(2, "Unknown", "145.100000", { mode: "USB" }),
	]));
	assert.deepEqual(result.problems.map((p) => [p.column, p.skipped]), [["rToneFreq", true], ["Mode", true]]);
	assert.deepEqual(model.channels.map((c) => c.name), ["First", "Second"]);
	importTable(model, "Location,Name,Frequency\n1,Updated,446.10625\n");
	assert.deepEqual([first.name, first.rxHz, first.txHz, first.txTone], ["Updated", 446106250, 446606250, "123.0"]);
	const native = exportTable({ channels: [first] }, "channels");
	assert.equal(importTable(model, native).removed, 1);
	assert.deepEqual(model.channels, [first]);
});

test("cut and paste moves a channel above 220 others and keeps its references through undo and binary save", () => {
	const model = empty();
	for (let i = 1; i <= 221; i++) model.channels.push(newChannel({ number: i, name: `Channel ${i}` }));
	const first = model.channels[0], last = model.channels.at(-1);
	const contact = newContact({ number: 1, name: "Local", id: 123 });
	model.contacts.push(contact);
	Object.assign(last, { mode: "dmr", contact, timeslot: 2, colorCode: 7, vox: true, tot: 90 });
	setKind(model, first, 9);
	first.fallback = last;
	const zone = { name: "Local zone", channels: [last, first] };
	model.zones.push(zone);
	const cut = holdChannels([last], true);
	assert.equal(model.channels.at(-1), last);
	assert.equal(planChannelPaste(model, cut, last), null);
	const history = new History();
	history.record(model, "move");
	assert.equal(planChannelPaste(model, cut, first)(), last);
	assert.equal(model.channels[0], last);
	assert.equal(last.number, 1);
	assert.equal(first.fallback, last);
	assert.equal(zone.channels[0], last);
	assert.equal(history.undo(model), "move");
	assert.equal(model.channels.at(-1), last);
	assert.equal(last.number, 221);
	assert.equal(history.redo(model), "move");
	const reopened = decode(encode(model));
	const stored = reopened.channels[0];
	assert.deepEqual([stored.name, stored.timeslot, stored.colorCode, stored.vox, stored.tot],
		["Channel 221", 2, 7, true, 90]);
	assert.equal(stored.contact, reopened.contacts[0]);
	assert.equal(reopened.zones[0].channels[0], stored);
	assert.equal(reopened.channels[1].fallback, stored);
});

test("copy snapshots digital parameters, keeps linked records and leaves a reusable clipboard", () => {
	const model = empty();
	const source = newChannel({ number: 4, name: "D-STAR" });
	const target = newChannel({ number: 12, name: "Target" });
	setKind(model, source, 9);
	source.params.ur = "CQCQCQ";
	source.fallback = target;
	model.channels.push(source, target);
	const held = holdChannels([source], false);
	source.params.ur = "N0CALL";
	const copy = planChannelPaste(model, held, target)();
	assert.deepEqual(model.channels, [source, copy, target]);
	assert.equal(source.number, 4);
	assert.equal(copy.params.ur, "CQCQCQ");
	assert.equal(copy.fallback, target);
	copy.params.ur = "E";
	assert.ok(canPasteChannels(model, held));
	assert.equal(planChannelPaste(model, held, null)().params.ur, "CQCQCQ");
});
