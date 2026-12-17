// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import {
	customFirmwareRelease, hasDstarGaussianTx, isPhase2Release, isStandardPreset, moduleOmissions,
	phase2Omissions, preferredFirmwarePreset,
} from "../static/js/flasher/custommodes.js";
import { localizedRelease, matchesLanguage } from "../static/js/flasher/languages.js";
import { loadFirmwareCatalog, loadReleaseCatalog } from "../static/js/flasher/releases.js";

const normalFeatures = "FM,DMR,P25,P25_TRUNK,NXDN,YSF,M17,DSTAR,APRS,MDC1200,RSSI_GRAPH,MONITOR_SCAN,CW,DMR_REPLAY";
const full = (board) => ({ board, variant: "full", features: normalFeatures, git_time: 30 });
const phase2 = (board) => ({ ...full(board), variant: "p25-phase2",
	features: normalFeatures.split(",").filter((name) => name !== "DMR_REPLAY" && (board !== "dm36" || name !== "M17"))
		.concat("P25_PHASE2").join(",") });

for (const board of ["dm32", "dm36"]) {
	test(`${board} identifies Gaussian D-STAR TX on the selected firmware`, () => {
		for (const release of [full(board), phase2(board)]) {
			assert.equal(hasDstarGaussianTx(release), false);
			assert.equal(hasDstarGaussianTx({ ...release, features: `${release.features},DSTAR_TX_GMSK` }), true);
		}
		assert.equal(hasDstarGaussianTx({ board, features: "DSTAR_TX_GMSK" }), false);
	});

	test(`${board} defaults to Phase 2 on a new install and an ordinary Full update`, () => {
		const releases = [full(board), phase2(board)];
		assert.equal(preferredFirmwarePreset(releases, board), "p25-phase2");
		assert.equal(preferredFirmwarePreset(releases, board, "full", normalFeatures), "p25-phase2");
		assert.equal(preferredFirmwarePreset(releases, board, "custom", normalFeatures), "p25-phase2");
		assert.ok(isStandardPreset("p25-phase2"));
		assert.ok(isStandardPreset("full"));
	});

	test(`${board} keeps lean builds and recognizes the Phase 2 binary's custom preset`, () => {
		const lean = { ...full(board), variant: "dmr-fm", features: "FM,DMR" };
		const multi = { ...full(board), variant: "multimode" };
		const releases = [full(board), phase2(board), lean, multi];
		assert.equal(preferredFirmwarePreset(releases, board, "dmr-fm", lean.features), "dmr-fm");
		assert.equal(preferredFirmwarePreset(releases, board, "multimode", multi.features), "multimode");
		assert.equal(preferredFirmwarePreset(releases, board, "custom", phase2(board).features), "p25-phase2");
		assert.equal(preferredFirmwarePreset(releases, board, "custom", "FM,DMR,CW"), "custom");
	});

	test(`${board} retains Phase 2 on update when its VERSION reply lacks the manifest-only capability`, () => {
		const releases = [full(board), phase2(board)];
		const runtime = { preset: "custom", release: "52ec6d21-p25p2",
			features: phase2(board).features.split(",").filter((name) => name !== "P25_PHASE2").join(",") };
		assert.equal(preferredFirmwarePreset(releases, board, runtime.preset, runtime.features, runtime.release), "p25-phase2");
		// A custom image with the same omitted modes is not proof of Phase 2.
		assert.equal(preferredFirmwarePreset(releases, board, runtime.preset, runtime.features, "52ec6d21"), "custom");
	});

	test(`${board} falls back to Full without an actual Phase 2 image for that model`, () => {
		const other = board === "dm32" ? "dm36" : "dm32";
		assert.equal(preferredFirmwarePreset([full(board), phase2(other)], board), "full");
		assert.equal(preferredFirmwarePreset([full(board), { ...phase2(board), features: normalFeatures }], board), "full");
		assert.equal(preferredFirmwarePreset([full(board)], board, "p25-phase2"), "full");
	});
}

test("Phase 2 omissions follow the actual selected manifest", () => {
	assert.deepEqual(phase2Omissions(phase2("dm32")), ["DMR_REPLAY"]);
	assert.deepEqual(phase2Omissions(phase2("dm36")), ["M17", "DMR_REPLAY"]);
	assert.deepEqual(phase2Omissions({ ...phase2("dm36"), features: normalFeatures + ",P25_PHASE2" }), []);
	assert.deepEqual(phase2Omissions(full("dm36")), []);
	assert.equal(isPhase2Release({ ...phase2("dm32"), board: "dm1701" }), false);
});

test("custom module selection does not silently exchange DMR replay for Phase 2", () => {
	const regular = full("dm32");
	assert.equal(customFirmwareRelease([phase2("dm32"), regular], moduleOmissions()), regular);
	assert.equal(customFirmwareRelease([phase2("dm32")], moduleOmissions()), undefined);
});

test("a same-commit Phase 2 publication reaches the picker while Pages is still deploying", async (t) => {
	const pages = "https://flasher.example/";
	const raw = "https://raw.githubusercontent.com/donttellmeimcute/dm32-web-cps-flasher/main/";
	t.mock.method(globalThis, "fetch", async (url) => ({ ok: true, json: async () => ({ releases:
		url.startsWith(pages) ? [full("dm32"), full("dm36")]
			: [full("dm32"), phase2("dm32"), full("dm36"), phase2("dm36")],
	}) }));
	const catalog = await loadReleaseCatalog(pages);
	for (const board of ["dm32", "dm36"]) {
		assert.equal(preferredFirmwarePreset(catalog, board), "p25-phase2");
		assert.equal(catalog.find((entry) => entry.board === board && entry.variant === "p25-phase2").releaseRoot, raw);
	}
});

const app = readFileSync(new URL("../static/js/flasher/app.js", import.meta.url), "utf8");
const request = app.match(/async function requestBuild\(redraw\) \{[\s\S]*?\n\}/)[0];
const select = app.slice(app.indexOf("const extendedProfiles ="), app.indexOf("function resetFirmwareChoice()"));

test("DM-36 Update keeps Phase 2 and all languages when Pages still has 6bb69e2c", async (t) => {
	const pages = "https://flasher.example/";
	const main = "https://raw.githubusercontent.com/donttellmeimcute/dm32-web-cps-flasher/main/";
	const old = { ...phase2("dm36"), version: "6bb69e2c-p25p2", sha256: "a".repeat(64) };
	const current = { ...old, version: "15deae57-p25p2", sha256: "b".repeat(64), git_time: 31 };
	const codes = ["es", "en", "ru", "ja", "ko"];
	const languages = Object.fromEntries(codes.map((code, i) => [code, { size: 2, sha256: String(i).repeat(64) }]));
	let online = true;
	let latest = current;
	const requests = [];
	t.mock.method(globalThis, "fetch", async (url) => {
		requests.push(url);
		const base = url.startsWith(pages) ? old : latest;
		if (url.includes("firmware-languages.json")) {
			if (!online) throw new TypeError("offline");
			return { ok: true, json: async () => ({ [base.sha256]: { ...base, languages } }) };
		}
		return { ok: true, json: async () => ({ releases: [base] }) };
	});
	const data = await loadFirmwareCatalog(pages, true);
	assert.equal(requests.length, 4);
	assert.ok(requests.every((url) => /\.json\?check=\d+$/.test(url)));
	const S = { data, firmwarePreset: "p25-phase2", firmwareLanguage: "es" };
	const context = vm.createContext({ S, ROOT: pages, localizedRelease, firmwareReleases: () => S.data.releases,
		firmwarePresetId: (entry) => entry.variant });
	const version = app.match(/const updateVersion = \(\) => [^;]+;/)[0];
	vm.runInContext(select + "\n" + version + "\nglobalThis.target = updateVersion;", context);
	for (const code of codes) {
		S.firmwareLanguage = code;
		const rel = context.selectedFirmwareRelease();
		assert.equal(rel.releaseRoot, main);
		assert.equal(rel.baseSha256, current.sha256);
		assert.equal(rel.image, `firmware/languages/dm36/p25-phase2/${code}/dm36-p25-phase2-${code}.bin`);
		assert.equal(context.target(), current.version);
	}
	// A failed refresh can reuse a verified catalog entry only for the exact same release.
	online = false;
	S.data = await loadFirmwareCatalog(pages, true, data.languageImages);
	assert.equal(context.selectedFirmwareRelease().language, "ko");
	latest = { ...current, version: "bdf819fc-p25p2", sha256: "c".repeat(64), git_time: 32 };
	S.data = await loadFirmwareCatalog(pages, true, data.languageImages);
	assert.equal(context.selectedFirmwareRelease(), undefined);
	assert.equal(context.target(), latest.version);
});

test("a missing Pages language index uses the matching index and binaries on main", async (t) => {
	const pages = "https://flasher.example/";
	const base = { ...full("dm36"), version: "bringup-15deae57", sha256: "e".repeat(64) };
	t.mock.method(globalThis, "fetch", async (url) => {
		if (url.includes("releases.json")) return { ok: true, json: async () => ({ releases: [base] }) };
		if (url.startsWith(pages)) return { ok: false, status: 404 };
		return { ok: true, json: async () => ({ [base.sha256]: { ...base, releaseRoot: "https://invalid.example/",
			languages: { es: { size: 2, sha256: "f".repeat(64) } } } }) };
	});
	const { releases, languageImages } = await loadFirmwareCatalog(pages);
	assert.equal(releases[0].releaseRoot, pages);
	const image = localizedRelease(releases[0], "es", languageImages, pages);
	assert.equal(image.releaseRoot, "https://raw.githubusercontent.com/donttellmeimcute/dm32-web-cps-flasher/main/");
});

test("choosing Full after the default keeps Full through a fresh catalog and image verification", async () => {
	const makeRelease = (entry) => ({ ...entry, version: entry.variant, image: entry.variant + ".bin",
		manifest: entry.variant + ".json", sha256: entry.variant, releaseRoot: "/" });
	const releases = [makeRelease(full("dm36")), makeRelease(phase2("dm36"))];
	const S = { selection: {}, data: { releases }, radio: { id: "dm36", flash: {} }, board: { id: "dm36" },
		firmwarePreset: preferredFirmwarePreset(releases, "dm36") };
	const verified = [];
	const context = vm.createContext({
		S, ROOT: "/", selectionKey: () => "dm36", t: (key) => key, fb: () => ({}),
		errorText: String, diag: { currentError: () => null },
		firmwarePresetId: (entry) => entry.variant || "full",
		firmwareReleases: () => S.data.releases.filter((entry) => entry.board === S.radio.id),
		customFirmwareRelease, localizedRelease, matchesLanguage, loadFirmwareCatalog: async () => ({ releases }),
		verify: async (manifest, image, registry, board) => {
			assert.equal(board, "dm36");
			assert.deepEqual([...image], [1, 2]);
			verified.push(manifest.variant);
		},
		fetch: async (url) => {
			const entry = releases.find((row) => url === "/" + row.manifest || url === "/" + row.image);
			assert.ok(entry, "only the selected published firmware can be fetched");
			return { ok: true, json: async () => ({ ...entry, image: { sha256: entry.sha256 } }),
				arrayBuffer: async () => new Uint8Array([1, 2]).buffer };
		},
	});
	vm.runInContext(select + "\n" + request + "\nglobalThis.install = requestBuild;", context);
	await context.install(() => {});
	assert.equal(S.firmware.manifest.variant, "p25-phase2");
	S.firmwarePreset = "full";
	S.firmware = null;
	await context.install(() => {});
	assert.equal(S.firmware.manifest.variant, "full");
	assert.deepEqual(verified, ["p25-phase2", "full"]);
	// A slow response from Install must not overwrite a newer Update selection.
	S.firmware = null;
	context.verify = async () => { S.firmwarePreset = "p25-phase2"; S.build = null; };
	await context.install(() => {});
	assert.equal(S.firmware, null);
	context.fetch = async () => ({ ok: true, json: async () => ({ ...releases[1], version: "stale", image: { sha256: releases[1].sha256 } }),
		arrayBuffer: async () => new Uint8Array([1, 2]).buffer });
	await context.install(() => {});
	assert.equal(S.firmware, null);
	assert.ok(S.build.error);
});

test("both languages explain the experimental default, setup and omitted modes", () => {
	for (const lang of ["es", "en"]) {
		const strings = JSON.parse(readFileSync(new URL(`../generator/i18n/${lang}.json`, import.meta.url), "utf8"));
		assert.match(strings["flash.preset.p25-phase2"], /experimental/i);
		assert.match(strings["flash.phase2.receive"], /RF/);
		assert.match(strings["flash.phase2.omits"], /\{names\}/);
		assert.match(strings["flash.phase2.setup"], /P25T/);
		assert.match(strings["flash.dstar.gaussian_tx"], /D-STAR.*Icom/);
		assert.ok(strings["flash.phase2.omits.DMR_REPLAY"]);
	}
});

test("Full in English remains available when Pages only has some of this release's languages", async (t) => {
	const pages = "https://flasher.example/";
	const main = "https://raw.githubusercontent.com/donttellmeimcute/dm32-web-cps-flasher/main/";
	const base = { ...full("dm32"), version: "current", sha256: "a".repeat(64) };
	const image = { sha256: "b".repeat(64), size: 123 };
	const pack = languages => ({ [base.sha256]: { ...base, languages } });
	let raw = pack({ en: image, ja: image, ko: image });
	t.mock.method(globalThis, "fetch", async url => ({ ok: true, json: async () =>
		url.includes("releases.json") ? { releases: [base] } :
		url.startsWith(pages) ? pack({ es: image, ru: image, en: { ...image, size: 0 } }) : raw }));
	const data = await loadFirmwareCatalog(pages);
	for (const code of ["en", "es", "ru", "ja", "ko"]) {
		const rel = localizedRelease(data.releases[0], code, data.languageImages, pages);
		assert.equal(rel.releaseRoot, ["es", "ru"].includes(code) ? pages : main);
		assert.equal(rel.image, "firmware/languages/dm32/full/" + code + "/dm32-full-" + code + ".bin");
	}
	raw = pack({ ja: image });
	const refresh = await loadFirmwareCatalog(pages, true, data.languageImages);
	assert.equal(localizedRelease(base, "en", refresh.languageImages, pages).releaseRoot, main);
	raw = { [base.sha256]: { ...base, version: "older", languages: { en: image } } };
	const mismatch = await loadFirmwareCatalog(pages);
	assert.equal(localizedRelease(base, "en", mismatch.languageImages, pages), undefined);
});
