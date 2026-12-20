// SPDX-License-Identifier: MIT
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { unzip } from "../static/js/flasher/zip.js";
import { checkImages, checkHeader, checkPackage, readManifest } from "../flash/ic705/validate.js";
import { messages } from "../flash/ic705/text.js";
import { sha256 } from "../static/js/flasher/bytes.js";
const read = name => new Uint8Array(readFileSync(new URL("../" + name, import.meta.url)));
const text = name => new TextDecoder().decode(read(name));
const manifest = read("flash/ic705/release.json");
const release = await readManifest(manifest);
const bytes = key => read("firmware/ic705/" + release[key].name);
const sd = bytes("sd");
const files = await unzip(sd);

test("Open705 package and corresponding sources match the pinned release", async () => {
	await checkPackage(sd, "sd", release);
	await checkPackage(bytes("source"), "source", release);
	assert.deepEqual([...files.keys()].filter(n => /\.(bin|dat)$/i.test(n)).sort(),
		["IC-705/APP.BIN", "IC-705/BOOT.BIN", "IC-705/DSPPROG.BIN"]);
	for (const line of new TextDecoder().decode(files.get("SHA256SUMS")).trim().split("\n")) {
		const [hash, name] = line.split(/\s+/);
		assert.equal(await sha256(files.get(name)), hash);
	}
	const pair = new TextDecoder().decode(files.get("xe_pair.h"));
	assert.equal(pair, "#define XE_SIZE " + files.get("IC-705/DSPPROG.BIN").length +
		"u\n#define XE_CRC 0x" + release.dspCRC.toString(16).toUpperCase().padStart(8, "0") + "u\n");
});
test("reject incomplete, altered and mixed images, packages and manifests", async () => {
	const damaged = b => { const x = b.slice(); x[x.length - 1] ^= 1; return x; };
	await assert.rejects(readManifest(damaged(manifest)));
	await assert.rejects(checkPackage(damaged(sd), "sd", release));
	await assert.rejects(checkPackage(sd.subarray(0, -4), "sd", release));
	await assert.rejects(checkPackage(sd, "source", release));
	for (const name of Object.keys(release.files)) {
		const copy = new Map(files);
		copy.delete(name);
		await assert.rejects(checkImages(copy, release));
		copy.set(name, damaged(files.get(name)));
		await assert.rejects(checkImages(copy, release));
	}
	await assert.rejects(checkImages(files, { ...release, dspCRC: 0 }));
	const app = files.get("IC-705/APP.BIN");
	assert.throws(() => checkHeader(app, 0x20700000));
	for (const offset of [0, 28, 100, 512]) {
		const bad = app.slice();
		bad[offset] ^= 1;
		assert.throws(() => checkHeader(bad, 0x20100000));
	}
});
test("all five flashers link to the separate microSD route with a consistent language and asset version", async () => {
	const keys = [...text("flash/ic705/index.html").matchAll(/data-t="([^"]+)"/g)].map(m => m[1]);
	const hash = (await sha256(read("static/js/flasher/app.js"))).slice(0, 10);
	for (const lang of ["es", "en", "ru", "ja", "ko"]) {
		const page = text((lang === "es" ? "" : lang + "/") + "flash/index.html");
		assert.ok(page.includes('href="' + (lang === "es" ? "" : "../../flash/") + 'ic705/?lang=' + lang + '"'));
		assert.ok(page.includes("static/js/flasher/app.js?v=" + hash));
		assert.deepEqual(Object.keys(messages[lang]).sort(), Object.keys(messages.es).sort());
		for (const key of keys) assert.ok(messages[lang][key]);
	}
});
