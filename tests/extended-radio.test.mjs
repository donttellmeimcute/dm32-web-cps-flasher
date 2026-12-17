// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { verify } from "../static/js/flasher/manifest.js";
import { preferredFirmwarePreset } from "../static/js/flasher/custommodes.js";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url));
const json = (path) => JSON.parse(read(path));
const fb = json("data/flash-boards.json");
Object.assign(fb.boards, json("data/flash-dm36.json").boards);
const { radios } = json("data/radios.json");
const { releases } = json("data/releases.json");
const extendedRadio = json("data/extended-radio.json");
const app = read("static/js/flasher/app.js").toString();
const select = app.slice(app.indexOf("const firmwarePresetId ="), app.indexOf("function resetFirmwareChoice()"));
const request = app.match(/async function requestBuild\(redraw\) \{[\s\S]*?\n\}/)[0];

test("every flasher language distinguishes multimode from manual FM", () => {
	for (const lang of ["", "en/", "ru/", "ja/", "ko/"]) {
		const html = read(lang + "flash/index.html").toString();
		const labels = JSON.parse(html.match(/<script type="application\/json" id="i18n">(.*?)<\/script>/)[1]);
		assert.ok(labels["flash.preset.extended-tx"] && labels["flash.preset.extended-fm"]);
		assert.notEqual(labels["flash.preset.extended-tx"], labels["flash.preset.extended-fm"]);
		assert.match(labels["flash.extended_tx.bench"], /\{range\}.*DMR.*P25.*NXDN.*YSF.*M17.*D-STAR/);
		assert.match(labels["flash.extended_fm.bench"], /\{range\}/);
	}
});

function picker(id, profile = "extended-tx", editManifest = (m) => m) {
	const radio = radios.find((r) => r.id === id);
	const S = { radio, board: fb.boards[radio.flash.board], data: { releases, extendedRadio },
		firmwarePreset: profile, firmwareLanguage: "ja" };
	const ctx = vm.createContext({ S, ROOT: "", fb: () => fb, verify, selectionKey: () => id,
		t: (key, vars) => vars?.error || key, errorText: String, diag: { currentError: () => null },
		loadFirmwareCatalog: async () => ({ releases }),
		fetch: async (path) => ({ ok: true, json: async () => editManifest(json(path)),
			arrayBuffer: async () => Uint8Array.from(read(path)).buffer }),
	});
	vm.runInContext(select + "\n" + request, ctx);
	return ctx;
}

test("both profiles are opt-in, never an automatic or custom-mode candidate", () => {
	assert.deepEqual(Object.keys(extendedRadio).sort(), ["extended-fm", "extended-tx"]);
	for (const catalog of Object.values(extendedRadio))
		assert.deepEqual(Object.keys(catalog).sort(), ["dm32", "dm36", "mduv390-10w", "mduv390-5w"]);
	assert.ok(!releases.some((r) => /-x(fm|tx)$/.test(r.version)));
	assert.equal(picker("dm1701").selectedFirmwareRelease(), undefined);
	for (const id of Object.keys(extendedRadio["extended-tx"]))
		assert.ok(!Object.hasOwn(extendedRadio, preferredFirmwarePreset(releases, id)));
});

for (const [profile, catalog] of Object.entries(extendedRadio)) {
	for (const [id, rel] of Object.entries(catalog)) {
		test(`${id} ${profile} loads the verified bilingual image even with a different language selected`, async () => {
			const ctx = picker(id, profile);
			assert.equal(ctx.selectedFirmwareRelease().image, rel.image);
			await ctx.requestBuild(() => {});
			assert.equal(ctx.S.build, null);
			const { manifest, image } = ctx.S.firmware;
			assert.equal(manifest.codec.included, false);
			assert.ok(manifest.features.split(",").includes("LANG_ES"));
			assert.equal(manifest.version, rel.version);
			assert.equal(manifest.image.sha256, rel.sha256);
			assert.equal(image.length, rel.size);
			if (manifest.board === "mduv380") {
				const wrong = { POWER: id.endsWith("-5w") ? "10w" : "5w" };
				await assert.rejects(verify(manifest, image, fb, manifest.board, wrong), /POWER=/);
			}
		});
	}
}
test("a replaced image, commit or codec declaration fails before flashing", async () => {
	for (const edit of [(m) => { m.image.sha256 = "0".repeat(64); },
		(m) => { m.git_full = "0".repeat(40); }, (m) => { m.codec.included = true; }]) {
		const ctx = picker("dm32", "extended-tx", (m) => { edit(m); return m; });
		await ctx.requestBuild(() => {});
		assert.ok(ctx.S.build.error);
		assert.ok(!ctx.S.firmware);
	}
});

test("a manual FM image cannot be substituted for the multimode profile", async () => {
	const ctx = picker("dm32");
	ctx.S.data.extendedRadio = { "extended-tx": extendedRadio["extended-fm"] };
	assert.equal(ctx.selectedFirmwareRelease(), undefined);
	await ctx.requestBuild(() => {});
	assert.ok(ctx.S.build.error);
	assert.ok(!ctx.S.firmware);
});
