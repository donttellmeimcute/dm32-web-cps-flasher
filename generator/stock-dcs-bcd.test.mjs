// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { test } from "node:test";
import { dm32Tone } from "../static/js/codeplug/stock_baofeng.js";

const tone = (v) => dm32Tone(new Uint8Array([v & 0xFF, v >> 8]), 0);

test("a stock DCS word holds its three octal digits as BCD nibbles", () => {
	// The codes that were converted wrongly (DM32-nxdn-p25#338): read as hex and shown in decimal, or dropped above 777
	assert.deepEqual([0x8036, 0x8043, 0x8114, 0x8734, 0x8754, 0x8732].map(tone),
		["D036N", "D043N", "D114N", "D734N", "D754N", "D732N"]);
});

test("a DCS nibble above 7 is not a code, and the other tone words are unchanged", () => {
	assert.deepEqual([0x80A5, 0x8089, 0x9999].map(tone), [null, null, null]);
	assert.deepEqual([0xFFFF, 0, 0x1035, 0x0670].map(tone), ["", "", "103.5", "67.0"]);
});
