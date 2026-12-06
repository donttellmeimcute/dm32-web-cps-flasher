// SPDX-License-Identifier: MIT
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { prepareImage, blockPacket, program, blockCount } from "../flash/rt1000/protocol.js";
const base = new URL("../firmware/rt1000/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("release.json", base)));
const bytes = readFileSync(new URL(manifest.file, base));
test("verified RT-1000 application and serial bootloader exchange", async () => {
	assert.equal(createHash("sha256").update(bytes).digest("hex"), manifest.sha256);
	const image = prepareImage(bytes);
	assert.throws(() => prepareImage(new Uint8Array(8)));
	const writes = [], acks = [], progress = [];
	await program(image, p => writes.push(p), ms => acks.push(ms), () => {}, n => progress.push(n));
	assert.equal(acks.length, 4 + blockCount - 1);
	assert.equal(writes.length, 4 + blockCount);
	assert.equal(progress.at(-1), blockCount);
	assert.deepEqual([...writes[0]], [57, 51, 5, 16, 40]);
	assert.deepEqual([...writes[3]], [57, 51, 5, 85, 109]);
	assert.deepEqual(writes[4], blockPacket(image, 0));
	assert.deepEqual([...writes[4 + 64].slice(0, 3)], [87, 0, 0]);
	let count = 0;
	await assert.rejects(program(image, () => count++, () => {throw Error("NAK")}, () => {}, () => {}), /NAK/);
	assert.equal(count, 1);
});
