// SPDX-License-Identifier: MIT
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { verify } from "../static/js/flasher/manifest.js";
import * as presets from "../static/js/flasher/custommodes.js";

const read = path => readFileSync(new URL("../" + path, import.meta.url));
const json = path => JSON.parse(read(path));
const entry = json("data/signal-tools.json").dm32;
const eyeCandy = json("data/signal-tools-eye-candy.json").dm32;
const app = read("static/js/flasher/app.js").toString();
const boards = json("data/flash-boards.json");

test("Signal Tools is opt-in, isolated to DM32 and localized", () => {
    for (const prefix of ["", "en/", "ru/", "ja/", "ko/"]) {
        const page = read(prefix + "flash/index.html").toString();
        const strings = JSON.parse(page.match(/id="i18n">(.+?)<\/script>/s)[1]);
        assert.match(strings["flash.preset.signal-tools"], /Signal Tools/);
        assert.match(strings["flash.signal_tools.info"], /TETRA/);
        assert.equal(strings["flash.preset.signal-tools-eye-candy"], "Signal Tools · Themes and Flags");
        assert.match(strings["flash.eye_candy.info"], /vvd4e.*\*.*#.*Eye Candy/);
        assert.match(strings["flash.eye_candy.archive"], /ZIP/);
        assert.match(strings["flash.eye_candy.source"], /ZIP/);
    }
    const data = { ...json("data/releases.json"), extendedRadio: {
        ...json("data/extended-radio.json"), "tetra-rx": json("data/tetra.json"),
        "signal-tools": json("data/signal-tools.json"),
        "signal-tools-eye-candy": json("data/signal-tools-eye-candy.json"),
    }};
    const S = {data, radio: {id:"dm32", flash:{}}, firmwarePreset:"full"};
    const h = (tag, props, ...children) => ({tag,props,children});
    const env = {...presets, S, ROOT:"", t:k=>k, tOr:k=>k, h};
    const code = app.slice(app.indexOf("const firmwarePresetId ="),app.indexOf("function firmwarePresetNotice("));
    const api = Function(...Object.keys(env), code + "\nreturn {firmwarePresetPicker,selectedFirmwareRelease,extendedRadioRelease}")( ...Object.values(env));
    const select = api.firmwarePresetPicker(()=>{}).children[1];
    const options = select.children[0].map(o=>o.props.value);
    for (const id of ["full","p25-phase2","tetra-rx","signal-tools","signal-tools-eye-candy"]) assert.ok(options.includes(id),id);
    assert.equal(S.firmwarePreset,"full");
    select.props.onchange({target:{value:"signal-tools"}});
    assert.equal(api.selectedFirmwareRelease().image,entry.image);
    assert.equal(api.extendedRadioRelease("tetra-rx").image,data.extendedRadio["tetra-rx"].dm32.image);
    for (const id of ["dm36","dm1801pro","db25d"]) {
        S.radio.id=id;
        assert.equal(api.selectedFirmwareRelease(),undefined);
        assert.equal(api.extendedRadioRelease("signal-tools-eye-candy"),undefined);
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

test("Vivid Themes and Flags loads through the flasher, with the matching archive and source", async () => {
    const profile = "signal-tools-eye-candy";
    const root = "../../";
    const S = {radio: {id:"dm32", flash:{}}, board: {id:"dm32"}, firmwarePreset:"full"};
    const h = (tag, props, ...children) => ({tag, props, children:children.flat()});
    let manifest = json(eyeCandy.manifest);
    const env = {
        ...presets, S, ROOT:root, t:k=>k, tOr:k=>k, h, verify,
        selectionKey:()=>"", errorText:String, diag:{currentError:()=>null},
        loadFirmwareCatalog:async()=>json("data/releases.json"),
        fetch:async url => {
            assert.ok(url.startsWith(root));
            const path = url.slice(root.length);
            return new Response(path === eyeCandy.manifest ? JSON.stringify(manifest) : read(path));
        },
    };
    const sections = [
        ["async function loadData()", "// Every image comes"],
        ["const firmwarePresetId =", "function ownFirmwareFields("],
        ["async function requestBuild(", "function fitText("],
    ].map(([from,to]) => app.slice(app.indexOf(from),app.indexOf(to)));
    const api = Function(...Object.keys(env), sections.join("\n") +
        "\nreturn {loadData,firmwarePresetPicker,firmwarePresetNotice,requestBuild}")( ...Object.values(env));
    S.data = await api.loadData();
    const select = api.firmwarePresetPicker(()=>{}).children[1];
    const choose = value => select.props.onchange({target:{value}});
    choose(profile);
    await api.requestBuild(()=>{});
    assert.equal(S.build,null);
    assert.equal(S.firmware.manifest.version,"c0df4497-vvd4e");
    assert.equal(S.firmware.variant,"multimode");
    assert.equal(S.firmware.image.length,eyeCandy.size);
    const links = api.firmwarePresetNotice().children.find(c=>c.props.class==="actions").children;
    assert.deepEqual(links.map(a=>a.props.href),[root+eyeCandy.archive,root+eyeCandy.source]);
    for (const key of ["archive","source"])
        assert.equal(createHash("sha256").update(read(eyeCandy[key])).digest("hex"),eyeCandy[key+"_sha256"]);
    for (const invalid of [
        {...manifest,features:manifest.features.replace("EYE_CANDY","SIGNAL_TOOLS")},
        {...manifest,features:manifest.features+",TETRA"},
        {...manifest,codec:{...manifest.codec,profile:"dm36"}},
    ]) {
        choose(profile);
        manifest = invalid;
        await api.requestBuild(()=>{});
        assert.equal(S.firmware,null);
        assert.ok(S.build.error);
    }
    choose("signal-tools");
    await api.requestBuild(()=>{});
    assert.equal(S.firmware.manifest.version,entry.version);
});
