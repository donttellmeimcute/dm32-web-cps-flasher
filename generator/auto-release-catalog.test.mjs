// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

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
