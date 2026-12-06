// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { verify } from "../static/js/flasher/manifest.js";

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
