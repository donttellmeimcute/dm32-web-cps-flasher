// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { checkInstallImage } from "../static/js/flasher/iap.js";
import { verify } from "../static/js/flasher/manifest.js";
import { BODY, fromArchive, pack, room, withTables } from "../static/js/flasher/tetratables.js";
import { analyze, decide, target } from "../static/js/flasher/c7000.js";
import { c7000Simulation } from "../static/js/flasher/fakec7000.js";
import { kitEntries } from "../static/js/flasher/manual.js";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url));
const json = (path) => JSON.parse(read(path));
const fb = json("data/flash-boards.json");
const dm36 = json("data/flash-dm36.json");
Object.assign(fb.boards, dm36.boards);
Object.assign(fb.c7000.boards, dm36.c7000.boards);
fb.c7000.profiles.push(...dm36.c7000.profiles);
Object.assign(fb.c7000.codec_maps, dm36.c7000.codec_maps);
const { radios } = json("data/radios.json");
const { releases } = json("data/releases.json");
const catalog = json("data/tetra.json");
const extendedRadio = { "tetra-rx": catalog };
const app = read("static/js/flasher/app.js").toString();
const select = app.slice(app.indexOf("const firmwarePresetId ="), app.indexOf("function resetFirmwareChoice()"));
const request = app.match(/async function requestBuild\(redraw\) \{[\s\S]*?\n\}/)[0];

function picker(id, profile = "tetra-rx", editManifest = (m) => m) {
	const radio = radios.find((r) => r.id === id);
	const S = { radio, board: fb.boards[radio.flash.board], data: { releases, extendedRadio },
		firmwarePreset: profile, firmwareLanguage: "ja" };
	const ctx = vm.createContext({ S, withTables, ROOT: "", fb: () => fb, verify, selectionKey: () => id,
		t: (key, vars) => vars?.error || key, errorText: String, diag: { currentError: () => null },
		loadFirmwareCatalog: async () => ({ releases }),
		fetch: async (path) => ({ ok: true, json: async () => editManifest(json(path)),
			arrayBuffer: async () => Uint8Array.from(read(path)).buffer }),
	});
	vm.runInContext(select + "\n" + request, ctx);
	return ctx;
}

test("separate opt-in TETRA profiles on boards with an integrated wide tap", () => {
	assert.deepEqual(Object.keys(catalog).sort(), ["db25d", "dm1801pro", "dm32", "dm36"]);
	assert.ok(!releases.some((r) => /-tetra$/.test(r.version)));
	for (const other of ["dm1701", "mduv390-5w", "md9600"])
		assert.equal(picker(other).selectedFirmwareRelease(), undefined);
	for (const lang of ["", "en/", "ru/", "ja/", "ko/"]) {
		const html = read(lang + "flash/index.html").toString();
		const labels = JSON.parse(html.match(/<script type="application\/json" id="i18n">(.*?)<\/script>/)[1]);
		assert.ok(labels["flash.preset.tetra-rx"]);
		assert.match(labels["flash.preset.tetra-lora"], /TETRA RX \+ LoRa APRS/);
		assert.match(labels["flash.tetra.lora"], /LoRa APRS/);
		assert.match(labels["flash.tetra.lora"], /#/);
		for (const key of ["title", "get", "pick", "filled", "unknown", "text", "skip", "metadata", "info", "preview", "dbb"])
			assert.ok(labels["flash.tetra." + key]);
		assert.match(html, /pyopower\/M17Forge/);
		assert.match(html, /9V1BF/);
	}
});

for (const [id, entry] of Object.entries(catalog)) {
	test(id + " verifies before local customization, preserves codec slot and exports original kit", async () => {
		const ctx = picker(id);
		await ctx.requestBuild(() => {});
		assert.equal(ctx.S.build, null);
		const fw = ctx.S.firmware;
		assert.equal(fw.tetra, "empty");
		assert.equal(fw.manifest.codec.included, false);
		assert.equal(fw.manifest.image.sha256, entry.sha256);
		const features = fw.manifest.features.split(",");
		assert.ok(features.includes("TETRA"));
		const lora = id === "dm32" || id === "dm36";
		assert.equal(ctx.tetraIncludesLoRa(), lora);
		assert.equal(entry.lora_aprs === true, lora);
		assert.equal(features.includes("LORA_TX"), lora);
		assert.equal(ctx.tetraLabel(), lora ? "flash.preset.tetra-lora" : "flash.preset.tetra-rx");
		if (lora) {
			for (const feature of ["APRS", "APRS_AFSK", "APRS_RX", "P25", "TALKAROUND"])
				assert.ok(features.includes(feature), id + " missing " + feature);
		}
		const block = process.env.RFOUNDRY_ETSI_ZIP ? await fromArchive(new Uint8Array(readFileSync(process.env.RFOUNDRY_ETSI_ZIP))) : pack(new Uint8Array(BODY));
		const filled = await withTables(fw, () => block);
		const r = room(filled.image);
		assert.equal(r.filled, true);
		assert.equal(room(fw.image).filled, false);
		if (id === "db25d") {
			assert.equal(fw.manifest.codec.profile, "db25d-018");
			const stage = ctx.S.radio.flash.first_stage;
			checkInstallImage(filled.image, stage);
			assert.deepEqual(filled.image.subarray(0, stage.size), new Uint8Array(fw.image.subarray(0, stage.size)));
		}
		const [start, data] = target(fb.c7000, id, filled.image);
		assert.ok(start + data.length <= fb.c7000.boards[id].slot[0]);
		assert.deepEqual(data.slice(r.at, r.at + block.length), block);
		const kit = kitEntries([], filled, id, null, "");
		assert.equal(kit[1].data, fw.image);
		await verify(fw.manifest, kit[1].data, fb, id);
	});
}

for (const id of ["dm32", "dm36"]) {
	test(id + " keeps the bootloader and codec across TETRA/LoRa, Phase 2 and Full updates", async () => {
		const ctx = picker(id);
		await ctx.requestBuild(() => {});
		const fw = ctx.S.firmware;
		const { c, progmem } = await c7000Simulation(fb.c7000, id, 7000, ctx.S.radio);
		const boot = progmem.slice(0, c.app_start);
		const [lo, hi] = c.boards[id].slot;
		const stock = await analyze(progmem, c, id);
		assert.equal(stock.firmware, "stock");
		const install = await decide(c, id, { flashCodec: stock.codec });
		assert.equal(install.mode, "write");
		const [at, bytes] = target(c, id, fw.image, install.slot);
		assert.equal(at, c.app_start);
		progmem.set(bytes, at);
		const reserved = progmem.slice(lo, hi);
		const check = async (image) => {
			assert.deepEqual(progmem.subarray(0, at), boot);
			// requestBuild runs in its own VM realm. Compare the bytes, independent of the typed array prototype.
			assert.equal(Buffer.compare(progmem.subarray(at, at + image.length), image), 0);
			assert.deepEqual(progmem.subarray(lo, hi), reserved);
			const state = await analyze(progmem, c, id);
			assert.equal(state.firmware, "rfoundry");
			assert.equal(state.slot?.codeSha, stock.codec.codeSha);
			return state.slotBytes;
		};
		let slotInFlash = await check(fw.image);
		const filled = await withTables(fw, () => pack(new Uint8Array(BODY)));
		const base = (variant) => new Uint8Array(read(releases.find((r) => r.board === id && r.variant === variant).image));
		for (const image of [base("p25-phase2"), filled.image, base("full"), fw.image]) {
			const update = await decide(c, id, { slotInFlash });
			assert.equal(update.mode, "keep");
			const [offset, data] = target(c, id, image, update.slot);
			assert.equal(offset, at);
			assert.ok(offset + data.length <= lo);
			progmem.set(data, offset);
			slotInFlash = await check(image);
		}
	});
}

test("the advertised LoRa tool must match the actual image and its APRS stack", async () => {
	for (const id of ["dm32", "dm36"]) {
		for (const missing of ["LORA_TX", "APRS", "APRS_RX", "APRS_AFSK"]) {
			const ctx = picker(id, "tetra-rx", (m) => ({
				...m, features: m.features.split(",").filter((f) => f !== missing).join(","),
			}));
			await ctx.requestBuild(() => {});
			assert.ok(ctx.S.build.error, id + " " + missing);
			assert.ok(!ctx.S.firmware);
		}
	}
	const other = picker("dm1801pro", "tetra-rx", (m) => ({ ...m, features: m.features + ",LORA_TX" }));
	await other.requestBuild(() => {});
	assert.ok(other.S.build.error && !other.S.firmware);
});

test("wrong mode, board, codec or git revision are refused", async () => {
	for (const edit of [(m) => { m.features = "FM,DMR"; }, (m) => { m.board = "dm36"; },
		(m) => { m.codec.included = true; }, (m) => { m.git_full = "0".repeat(40); }]) {
		const ctx = picker("dm32", "tetra-rx", (m) => { edit(m); return m; });
		await ctx.requestBuild(() => {});
		assert.ok(ctx.S.build.error);
		assert.ok(!ctx.S.firmware);
	}
});

test("both transports wait for DBB identification and an explicit speech choice", () => {
	const c7 = read("static/js/flasher/c7000ui.js").toString();
	const code = c7.slice(c7.indexOf("export function writeView()"), c7.indexOf("if (viaIap()) return routes.iapWriteView();"));
	assert.ok(code.startsWith("export function writeView()"));
	let forward, picker, fill;
	const fw = { tetra: "empty" };
	const state = { firmware: fw, forward: (button) => { forward = button; } };
	const context = vm.createContext({
		S: () => state, boardId: () => "db25d", notice: () => null, t: (k) => k,
		button: (label, fn) => fn, panel: () => ({ isConnected: true }), ctx: { render: () => {} },
		routes: { howToCheck: () => null, variantPicker: (fn) => { picker = fn; } },
		tablesNotice: (record, fn) => { fill = fn; },
	});
	vm.runInContext(code.replace("export ", "") + 'return "write"; }', context);
	state.variant = { code: "D64", via: "console" };
	context.writeView();
	assert.equal(forward, null);
	assert.equal(picker, undefined);
	state.variant = null;
	context.writeView();
	assert.equal(typeof picker, "function");
	assert.equal(forward, null);
	state.variant = { code: "DBB", via: "user" };
	picker(true);
	context.writeView();
	assert.equal(state.firmware.tetra, "empty");
	forward();
	assert.equal(state.firmware.tetra, "metadata");
	fill({ tetra: "filled" });
	assert.equal(state.firmware.tetra, "metadata");
	assert.equal(context.writeView(), "write");
});
