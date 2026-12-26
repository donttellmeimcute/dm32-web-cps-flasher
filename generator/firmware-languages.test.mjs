// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { initialLanguage, languages, localizedRelease, matchesLanguage } from "../static/js/flasher/languages.js";
import { hasNoScreen } from "../static/js/flasher/radiotop.js";
import { verify } from "../static/js/flasher/manifest.js";
import { localBuildCommand, moduleOmissions, customFirmwareRelease } from "../static/js/flasher/custommodes.js";
import { prepareImage } from "../flash/rt1000/protocol.js";

const read = path => readFileSync(new URL("../" + path, import.meta.url));
const json = path => JSON.parse(read(path));
const codes = Object.keys(languages);
const packs = json("data/firmware-languages.json");
const { releases } = json("data/releases.json");
const { radios } = json("data/radios.json");

test("both home pages and all five installers show the DM32 Full release in the catalog", () => {
	const full = releases.find(r => r.board === "dm32" && r.variant === "full");
	const image = read(full.image);
	assert.equal(json(full.manifest).version, full.version);
	assert.equal(image.length, full.size);
	assert.equal(createHash("sha256").update(image).digest("hex"), full.sha256);
	for (const [page, root] of [["index.html", ""], ["en/index.html", "../"]]) {
		const html = read(page).toString();
		const messages = json("generator/i18n/" + (root ? "en" : "es") + ".json");
		assert.ok(html.includes(messages["home.f_firmware"]), page + " Full heading");
		assert.ok(html.includes(messages["home.f_firmware_sync"]), page + " sync note");
		for (const [key, value] of Object.entries({ version: full.version, size: full.size + " B", sha256: full.sha256 }))
			assert.ok(html.includes(`id="fw-${key}">${value}<`), page + " " + key);
		for (const key of ["image", "manifest"])
			assert.ok(html.includes(`id="fw-${key}" href="${root}${full[key]}"`), page + " " + key);
		assert.ok(html.includes(`id="fw-notes" href="https://github.com/donttellmeimcute/DM32-nxdn-p25/releases/tag/v${full.version}"`), page);
	}
	for (const code of codes) {
		const page = (code === "es" ? "" : code + "/") + "flash/index.html";
		assert.ok(read(page).toString().includes(` · NXDN-P25-DM32 ${full.version} · <time`), page);
	}
});

test("all localized images pass the same model, codec and memory checks as base releases", async () => {
	const fb = json("data/flash-boards.json");
	const dm36 = json("data/flash-dm36.json");
	Object.assign(fb.boards, dm36.boards);
	Object.assign(fb.c7000.boards, dm36.c7000.boards);
	fb.c7000.profiles.push(...dm36.c7000.profiles);
	Object.assign(fb.c7000.codec_maps, dm36.c7000.codec_maps);
	for (const base of releases) {
		const radio = radios.find(r => r.id === base.board);
		assert.ok(radio);
		if (hasNoScreen(radio)) {
			assert.equal(localizedRelease(base, null, packs), base);
			assert.equal(packs[base.sha256], undefined);
			continue;
		}
		const hashes = new Set();
		for (const code of codes) {
			const release = localizedRelease(base, code, packs, "../");
			assert.ok(release, [base.board, base.variant, code].join(" "));
			const m = json(release.manifest);
			const bytes = new Uint8Array(read(release.image));
			assert.equal(m.image.sha256, release.sha256);
			assert.equal(m.variant, base.variant);
			assert.equal(m.version, base.version);
			assert.ok(matchesLanguage(m, release));
			assert.equal(matchesLanguage({...m, language: "other"}, release), false);
			assert.equal(matchesLanguage({...m, base_sha256: "wrong"}, release), false);
			await verify(m, bytes, fb, radio.flash.board, radio.flash.fixed_options);
			hashes.add(release.sha256);
		}
		assert.equal(hashes.size, codes.length);
	}
});

test("no implicit fallback on missing packs or changed source releases", () => {
	const base = releases.find(r => r.board === "dm32");
	assert.equal(initialLanguage("es","ja"),"ja");
	assert.equal(initialLanguage("ko","xx"),"ko");
	assert.equal(initialLanguage("xx"),"en");
	for (const code of codes) {
		assert.equal(localizedRelease(base, code, {}), undefined);
		for (const key of ["version","board","sha256","variant"])
			assert.equal(localizedRelease({...base, [key]:"other"}, code, packs), undefined);
		assert.ok(localBuildCommand(new Set(["satellite"]),code).endsWith("--lang " + code + " --without satellite"));
	}
	assert.throws(() => localBuildCommand(new Set(), "bad"));
});

test("all Radtel images match their declared model, language and digest", () => {
	for (const board of ["rt950","rt1000"]) {
		const root = "firmware/" + board + "/";
		const table = json(root + "languages.json");
		const digests = new Set();
		for (const code of codes) {
			const m = table[code];
			const bytes = read(root+m.file);
			assert.equal(m.board, board+"pro");
			assert.equal(m.language,code);
			assert.equal(m.file, board+"-"+code+(board==="rt950"?".btf":".bin"));
			assert.equal(bytes.length,m.size);
			assert.equal(createHash("sha256").update(bytes).digest("hex"),m.sha256);
			if (board === "rt1000") prepareImage(bytes);
			digests.add(m.sha256);
		}
		assert.equal(digests.size, codes.length);
	}
});

test("the custom picker reaches every mode combination in every language", () => {
	const dm32 = releases.filter(r => r.board === "dm32");
	for (const entry of dm32.filter(r => r.variant.startsWith("modes-"))) {
		const omitted = moduleOmissions(entry.off, entry.features);
		const selected = customFirmwareRelease(dm32, omitted);
		assert.equal(selected, entry);
		for (const code of codes) assert.equal(localizedRelease(selected, code, packs, "").language, code);
	}
});

test("all five pages preserve message placeholders and link to the matching installers", () => {
	const page = code => read((code === "es" ? "" : code + "/") + "flash/index.html").toString();
	const strings = html => JSON.parse(html.match(/id="i18n">(.*?)<\/script>/)[1]);
	const placeholders = s => (s.match(/\{\w+\}/g) || []).sort();
	const base = strings(page("en"));
	for (const code of codes) {
		const html = page(code);
		const messages = strings(html);
		assert.ok(html.includes('<html lang="' + code + '"'));
		for (const board of ["rt950","rt1000"]) assert.ok(html.includes(board + "/?lang=" + code));
		for (const language of codes) assert.ok(html.includes('lang="' + language + '" hreflang="' + language + '"'));
		for (const [key, value] of Object.entries(base)) {
			assert.ok(messages[key], code+" "+key);
			assert.deepEqual(placeholders(messages[key]), placeholders(value), code+" "+key);
		}
	}
});

test("every legal DM32 digital-mode selection has a prebuilt image in each language", () => {
	const dm32 = releases.filter(r => r.board === "dm32");
	// Enumerate controls independently of the catalog. A missing preset must fail this test.
	let options = [new Set(["satellite"])];
	for (const mode of ["p25", "nxdn", "ysf", "m17", "dstar"])
		options = options.flatMap(off => [off, new Set([...off, mode])]);
	for (const off of options) {
		const selected = customFirmwareRelease(dm32, off);
		assert.ok(selected, "Missing combination omitting " + [...off]);
		for (const code of codes)
			assert.equal(localizedRelease(selected, code, packs, "")?.language, code, selected.variant + " " + code);
	}
});
