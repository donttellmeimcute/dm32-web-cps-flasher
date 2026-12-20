// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Lyra XE1POC
import { sha256, crc32, u32le, startsWith } from "../../static/js/flasher/bytes.js?v=b13dcbcbc9";
import { unzip } from "../../static/js/flasher/zip.js?v=9d89568e6b";

export const manifestHash = "9be8a439a0e9ce74de006ef3b4246d3733b1b043af8f263d464701f84aedd352";

export async function readManifest(bytes) {
	if (await sha256(bytes) !== manifestHash) throw Error("manifest");
	return JSON.parse(new TextDecoder().decode(bytes));
}

async function match(bytes, expected) {
	if (!bytes || bytes.length !== expected.bytes || await sha256(bytes) !== expected.sha256)
		throw Error("digest");
}

export function checkHeader(b, base) {
	if (b.length <= 512 || !startsWith(b, "IC705SDB") || u32le(b, 8) !== 1 ||
		u32le(b, 12) !== base || u32le(b, 16) !== b.length - 512 || u32le(b, 20) !== base ||
		u32le(b, 24) !== crc32(b.subarray(512)) || u32le(b, 28) !== crc32(b.subarray(0, 28)) ||
		b.subarray(32, 512).some(x => x !== 0)) throw Error("Open705 image");
}

export async function checkImages(files, release) {
	for (const [name, expected] of Object.entries(release.files)) await match(files.get(name), expected);
	checkHeader(files.get("IC-705/APP.BIN"), 0x20100000);
	checkHeader(files.get("IC-705/BOOT.BIN"), 0x20700000);
	if (crc32(files.get("IC-705/DSPPROG.BIN")) !== release.dspCRC) throw Error("DSP");
}

export async function checkPackage(bytes, kind, release) {
	await match(bytes, release[kind]);
	if (kind === "sd") await checkImages(await unzip(bytes), release);
}
