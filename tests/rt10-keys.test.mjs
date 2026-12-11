// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import { CodeplugImage } from "../static/js/codeplug/image.js";
import { decode, encode } from "../static/js/codeplug/model.js";

const address = 0x7524;
const keyBytes = (image) => Array.from(image.bytes.subarray(address, address + 20));

test("RT10 assigns a chosen side-key gesture while preserving the other assignments", () => {
	const original = CodeplugImage.blank();
	original.bytes.set([2, 0x4B, 2, 7, 0, 25, 11, 4], address);
	const model = decode(original);
	assert.deepEqual(model.general.rt10TalkaroundKeys, [false, false, false, true]);
	assert.deepEqual(keyBytes(encode(model)), keyBytes(original));

	model.general.rt10TalkaroundKeys = [false, true, false, false];
	const result = encode(model);
	assert.deepEqual(keyBytes(result).slice(0, 8), [2, 0x4B, 2, 25, 0, 0, 11, 4]);
	assert.deepEqual(keyBytes(result).slice(8), keyBytes(original).slice(8));
	assert.deepEqual(decode(result).general.rt10TalkaroundKeys, [false, true, false, false]);
});

test("RT10 keeps unedited quick keys and migrates layout 1 on the first change", () => {
	const original = CodeplugImage.blank();
	original.bytes.set([1, 0x4B, 2, 0, 7, 0, 0, 0, 0, 0, 4, 0, 3, 0], address);
	const model = decode(original);
	assert.deepEqual(keyBytes(encode(model)), keyBytes(original));
	model.general.rt10TalkaroundKeys[2] = true;
	assert.deepEqual(keyBytes(encode(model)).slice(0, 8), [2, 0x4B, 2, 7, 25, 0, 4, 3]);

	const unmarked = CodeplugImage.blank();
	const fresh = decode(unmarked);
	assert.deepEqual(keyBytes(encode(fresh)), keyBytes(unmarked));
	fresh.general.rt10TalkaroundKeys[3] = true;
	assert.deepEqual(keyBytes(encode(fresh)), [2, 0x4B, 0, 0, 0, 25, ...Array(14).fill(0)]);
});
