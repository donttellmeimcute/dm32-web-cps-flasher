// SPDX-License-Identifier: MIT
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verify } from "../static/js/flasher/manifest.js";
import * as presets from "../static/js/flasher/custommodes.js";

const read = path => readFileSync(new URL("../" + path, import.meta.url));
const json = path => JSON.parse(read(path));
const entry = json("data/signal-tools.json").dm32;
const app = read("static/js/flasher/app.js").toString();
const boards = json("data/flash-boards.json");

test("Signal Tools is opt-in, isolated to DM32 and localized", () => {
    for (const prefix of ["", "en/", "ru/", "ja/", "ko/"]) {
        const page = read(prefix + "flash/index.html").toString();
        const strings = JSON.parse(page.match(/id="i18n">(.+?)<\/script>/s)[1]);
        assert.match(strings["flash.preset.signal-tools"], /Signal Tools/);
        assert.match(strings["flash.signal_tools.info"], /TETRA/);
    }
    const data = { ...json("data/releases.json"), extendedRadio: {
        ...json("data/extended-radio.json"), "tetra-rx": json("data/tetra.json"),
        "signal-tools": json("data/signal-tools.json"),
    }};
    const S = {data, radio: {id:"dm32", flash:{}}, firmwarePreset:"full"};
    const h = (tag, props, ...children) => ({tag,props,children});
    const env = {...presets, S, ROOT:"", t:k=>k, tOr:k=>k, h};
    const code = app.slice(app.indexOf("const firmwarePresetId ="),app.indexOf("function firmwarePresetNotice("));
    const api = Function(...Object.keys(env), code + "\nreturn {firmwarePresetPicker,selectedFirmwareRelease,extendedRadioRelease}")( ...Object.values(env));
    const select = api.firmwarePresetPicker(()=>{}).children[1];
    const options = select.children[0].map(o=>o.props.value);
    for (const id of ["full","p25-phase2","tetra-rx","signal-tools"]) assert.ok(options.includes(id),id);
    assert.equal(S.firmwarePreset,"full");
    select.props.onchange({target:{value:"signal-tools"}});
    assert.equal(api.selectedFirmwareRelease().image,entry.image);
    assert.equal(api.extendedRadioRelease("tetra-rx").image,data.extendedRadio["tetra-rx"].dm32.image);
    for (const id of ["dm36","dm1801pro","db25d"]) {
        S.radio.id=id;
        assert.equal(api.selectedFirmwareRelease(),undefined);
    }
});

test("DM32 release matches the pinned digest, board, codec and memory layout", async () => {
    const m = json(entry.manifest), bytes = new Uint8Array(read(entry.image));
    assert.equal(entry.variant,"signal-tools");
    assert.equal(m.variant,entry.variant);
    assert.equal(m.git_full,entry.git_full);
    assert.equal(m.version,entry.version);
    assert.match(m.version,/-sig$/);
    assert.equal(m.image.sha256,entry.sha256);
    assert.equal(bytes.length,entry.size);
    assert.equal(m.codec.included,false);
    assert.ok(m.features.split(",").includes("SIGNAL_TOOLS"));
    assert.ok(!m.features.split(",").includes("TETRA"));
    await verify(m,bytes,boards,"dm32");
    await assert.rejects(verify(m,bytes,boards,"dm1801pro"));
    bytes[0] ^= 1;
    await assert.rejects(verify(m,bytes,boards,"dm32"),/SHA-256/);
});
