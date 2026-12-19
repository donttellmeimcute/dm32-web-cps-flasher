// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { verify } from "../static/js/flasher/manifest.js";
import { c7000Simulation } from "../static/js/flasher/fakec7000.js";
import { analyze, locateCodec, lowPart, slotBytes, target } from "../static/js/flasher/c7000.js";
import { isDb25Multimode, isDb25Ysf, preferredFirmwarePreset } from "../static/js/flasher/custommodes.js";
import { languages, localizedRelease, matchesLanguage } from "../static/js/flasher/languages.js";

const read = path => readFile(new URL("../" + path, import.meta.url));
const json = async path => JSON.parse(await read(path));
const radios = (await json("data/radios.json")).radios;
const releases = (await json("data/releases.json")).releases;
const registry = await json("data/flash-boards.json");

for (const id of ["db25d", "dm1801pro", "rt10", "md380-uhf", "md380-vhf"]) {
    test(id + " uses its own bootloader, codec-free image and hardware options", async () => {
        const radio = radios.find(r => r.id === id);
        const release = releases.find(r => r.board === id && r.variant === "full");
        const m = await json(release.manifest);
        const image = await read(release.image);
        const board = await verify(m, image, registry, radio.flash.board, radio.flash.fixed_options);
        assert.equal(board.id, id.startsWith("md380-") ? "md380" : id);
        assert.equal(m.codec.included, false);
        assert.equal(m.image.sha256, release.sha256);
        assert.ok(m.features.split(",").includes("AUTO_DIGITAL"));
        assert.deepEqual(m.build_options || {}, radio.flash.fixed_options || {});
        await assert.rejects(verify(m, image, registry, "dm1701"));
        if (radio.flash.fixed_options) {
            const other = id === "md380-uhf" ? "vhf" : "uhf";
            await assert.rejects(verify(m, image, registry, "md380", {BAND: other}));
        } else {
            assert.ok(registry.c7000.boards[id]);
        }
        await read(radio.image);
        for (const file of ["flash/index.html", "en/flash/index.html"]) {
            const page = (await read(file)).toString();
            const labels = JSON.parse(page.match(/id="i18n">([^<]*)<\/script>/)[1]);
            for (const label of radio.flash.bootloader) assert.ok(labels[label], label);
        }
    });
}

test("DB25-D PRO System Fusion stays opt-in and uses the mobile IAP and codec layout in every language", async () => {
    const radio = radios.find(r => r.id === "db25d");
    const full = releases.find(r => r.board === radio.id && r.variant === "full");
    const base = releases.find(isDb25Ysf);
    assert.ok(base);
    assert.equal(preferredFirmwarePreset(releases, radio.id), "full");
    assert.equal(preferredFirmwarePreset(releases, radio.id, full.variant, full.features), "full");
    assert.equal(preferredFirmwarePreset(releases, radio.id, base.variant, base.features), "ysf");
    assert.ok(!isDb25Ysf({ ...base, board: "dm32" }));
    assert.ok(!isDb25Ysf({ ...base, off: "YSF" }));
    assert.ok(!isDb25Ysf({ ...base, features: "DMR,FM" }));
    assert.deepEqual(base.features.split(",").sort(), radio.config.ysf);
    await read(radio.flash.experimental_guide);
    const packs = await json("data/firmware-languages.json");
    const orig = await json(full.manifest);
    const header = (await read(full.image)).subarray(0, 4);
    for (const lang of ["original", ...Object.keys(languages)]) {
        const release = localizedRelease(base, lang, packs);
        assert.ok(release, lang);
        const m = await json(release.manifest), image = await read(release.image);
        assert.ok(isDb25Ysf(m));
        assert.equal(m.image.sha256, release.sha256);
        assert.equal(m.version, base.version);
        assert.equal(m.codec.included, false);
        assert.deepEqual(m.codec, orig.codec);
        assert.deepEqual(m.sectors, orig.sectors);
        assert.equal(m.ranges[0].addr, orig.ranges[0].addr);
        assert.deepEqual(image.subarray(0, 4), header);
        for (const mode of ["FM", "DMR", "NXDN", "P25", "AUTO_DIGITAL", "SATELLITE_TLE"])
            assert.ok(m.features.split(",").includes(mode), mode);
        for (const token of ["YSF", "DG-ID", "WIRES-X"]) assert.ok(image.includes(token), token);
        await verify(m, image, registry, radio.flash.board);
        await assert.rejects(verify(m, image, registry, "dm32"));
        if (lang === "original") continue;
        assert.ok(matchesLanguage(m, release));
        const html = (await read((lang === "es" ? "" : lang + "/") + "flash/index.html")).toString();
        const labels = JSON.parse(html.match(/id="i18n">([^<]*)<\/script>/)[1]);
        assert.match(labels["flash.preset.ysf"], /C4FM/);
        assert.match(labels["flash.db25d.ysf"], /DG-ID/);
    }
});

test("DB25-D PRO Multimode includes digital voice and Phase 2 RX in all languages", async () => {
    const radio = radios.find(r => r.id === "db25d");
    const base = releases.find(isDb25Multimode);
    assert.ok(base);
    assert.equal(base.variant, "multimode");
    assert.equal(preferredFirmwarePreset(releases, radio.id, base.variant, base.features), "multimode");
    assert.equal(preferredFirmwarePreset(releases, radio.id), "full");
    assert.ok(!isDb25Multimode({ ...base, board: "dm32" }));
    assert.ok(!isDb25Multimode({ ...base, off: "DSTAR" }));
    assert.ok(!isDb25Multimode({ ...base, features: base.features.replace("P25_PHASE2", "") }));
    assert.deepEqual(base.features.split(",").sort(), radio.config.multimode);
    const packs = await json("data/firmware-languages.json");
    const ysf = await json(releases.find(isDb25Ysf).manifest);
    for (const lang of ["original", ...Object.keys(languages)]) {
        const release = localizedRelease(base, lang, packs);
        assert.ok(release, lang);
        const m = await json(release.manifest), image = await read(release.image);
        assert.ok(isDb25Multimode(m));
        assert.equal(m.image.sha256, release.sha256);
        assert.equal(m.version, base.version);
        assert.deepEqual(m.codec, ysf.codec);
        assert.deepEqual(m.sectors, ysf.sectors);
        assert.equal(m.ranges[0].addr, ysf.ranges[0].addr);
        assert.equal(image.subarray(0, 4).toString("hex"), "2c1101c0");
        for (const mode of ["CW", "BCAST_FM", "APRS_RX", "APRS_DMR", "MDC1200", "HOTSPOT_M17", "DSTAR_TX_GMSK"])
            assert.ok(m.features.split(",").includes(mode), mode);
        for (const token of ["multimode", "DSTAR", "M17", "WIRES-X", "P25_PHASE2", "DPMR", "NXDN", "POCSAG"])
            assert.ok(image.includes(token), token);
        await verify(m, image, registry, radio.flash.board);
        await assert.rejects(verify(m, image, registry, "dm32"));
        if (lang === "original") continue;
        assert.ok(matchesLanguage(m, release));
        const html = (await read((lang === "es" ? "" : lang + "/") + "flash/index.html")).toString();
        const labels = JSON.parse(html.match(/id="i18n">([^<]*)<\/script>/)[1]);
        assert.ok(labels["flash.preset.db25d_all"]);
        for (const mode of ["M17", "D-STAR", "C4FM", "P25T", "dPMR"]) assert.ok(labels["flash.db25d.all"].includes(mode));
    }
});

test("DB25-D PRO preserves a simulated codec when switching between YSF and Multimode", async () => {
    const radio = radios.find(r => r.id === "db25d");
    const { c, progmem } = await c7000Simulation(registry.c7000, radio.id, 7000, radio);
    const codec = await locateCodec(lowPart(c, progmem), c, radio.id);
    assert.ok(codec);
    const slot = slotBytes(c, radio.id, codec);
    const packs = await json("data/firmware-languages.json");
    const [start, end] = c.boards[radio.id].slot;
    const calibration = progmem.slice(end);
    const install = releases.find(isDb25Ysf);
    const updates = [releases.find(isDb25Multimode), install].flatMap(base =>
        Object.keys(languages).map(lang => localizedRelease(base, lang, packs)));
    for (const release of [install, ...updates]) {
        const image = new Uint8Array(await read(release.image));
        const [at, bytes] = target(c, radio.id, image, release === install ? slot : null);
        assert.equal(at, c.app_start);
        if (release !== install) assert.ok(at + bytes.length <= start);
        progmem.set(bytes, at);
        const info = await analyze(progmem, c, radio.id);
        assert.equal(info.firmware, "rfoundry");
        assert.equal(info.slot?.codeSha, codec.codeSha);
        assert.deepEqual(progmem.subarray(end), calibration);
    }
});
