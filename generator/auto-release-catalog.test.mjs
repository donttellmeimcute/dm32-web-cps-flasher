// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { loadReleaseCatalog } from "../static/js/flasher/releases.js";

const load = path => readFile(new URL("../" + path, import.meta.url));
const json = async path => JSON.parse(await load(path));
const { radios } = await json("data/radios.json");
const { releases } = await json("data/releases.json");

for (const radio of radios) {
    test(radio.id + " offers a full AUTO build and valid images for all published presets", async () => {
        const images = releases.filter(r => r.board === radio.id);
        assert.equal(images.filter(r => r.variant === "full").length, 1);
        assert.equal(new Set(images.map(r => r.variant)).size, images.length);
        for (const row of images) {
            const m = await json(row.manifest);
            const data = await load(row.image);
            assert.equal(m.board, radio.flash.board, row.manifest);
            assert.equal(m.codec.included, false);
            assert.equal(m.version, row.version);
            assert.equal(m.image.file, row.image.split("/").pop());
            assert.equal(m.image.sha256, row.sha256);
            assert.equal(data.length, row.size);
            assert.equal(data.length, m.image.size);
            assert.equal(createHash("sha256").update(data).digest("hex"), row.sha256);
            for (const [option, value] of Object.entries(radio.flash.fixed_options || {})) {
                assert.equal(m.build_options?.[option], value, row.image);
            }
            assert.equal(row.features, m.features);
            if (row.variant === "full") assert.ok(m.features.split(",").includes("AUTO_DIGITAL"), row.image);
        }
    });
}

const pages = "https://flasher.example/";
const main = "https://raw.githubusercontent.com/donttellmeimcute/dm32-web-cps-flasher/main/";
const release = (board, git_time, variant = "full") => ({ board, git_time, variant });
const from = (entry, releaseRoot) => ({ ...entry, releaseRoot });
const catalog = (releases) => ({ ok: true, json: async () => ({ releases }) });

test("experimental models pick up new releases on main even when the DM32 catalog is unchanged", async (t) => {
    const dm32 = release("dm32", 30);
    const dm36Old = release("dm36", 10);
    const dm36New = release("dm36", 21);
    const tyt5Old = release("mduv390-5w", 11);
    const tyt5New = release("mduv390-5w", 22);
    const tyt10Old = release("mduv390-10w", 11);
    const tyt10New = release("mduv390-10w", 22);
    t.mock.method(globalThis, "fetch", async (url, { cache }) => {
        assert.equal(cache, "no-store");
        assert.match(url, /data\/releases\.json\?check=\d+$/);
        return catalog(url.startsWith(pages) ? [dm32, dm36Old, tyt5Old, tyt10Old] : [dm32, dm36New, tyt5New, tyt10New]);
    });
    assert.deepEqual(await loadReleaseCatalog(pages, true), [
        from(dm32, pages), from(dm36New, main), from(tyt5New, main), from(tyt10New, main),
    ]);
});

test("presets stay together when the newest releases come from different catalogs", async (t) => {
    const dm32New = release("dm32", 30);
    const dm32NewDmr = release("dm32", 30, "dmr-fm");
    const dm36New = release("dm36", 21);
    const pagesOnly = release("dm1701", 40);
    t.mock.method(globalThis, "fetch", async (url) => catalog(url.startsWith(pages)
        ? [dm32New, dm32NewDmr, release("dm36", 10), pagesOnly]
        : [release("dm32", 20), release("dm32", 20, "multimode"), dm36New]));
    assert.deepEqual(await loadReleaseCatalog(pages), [
        from(dm32New, pages), from(dm32NewDmr, pages), from(dm36New, main), from(pagesOnly, pages),
    ]);
});

test("the reachable catalog keeps serving firmware when the other source is unavailable", async (t) => {
    const dm32 = release("dm32", 30);
    t.mock.method(globalThis, "fetch", async (url) => {
        if (url.startsWith(main)) throw new TypeError("Network unavailable");
        return catalog([dm32]);
    });
    assert.deepEqual(await loadReleaseCatalog(pages), [from(dm32, pages)]);
});
