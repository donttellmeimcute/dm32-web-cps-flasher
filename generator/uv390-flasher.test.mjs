// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { verify, segments } from "../static/js/flasher/manifest.js";
import { KEEP, makePlan } from "../static/js/flasher/plan.js";

const read = (path) => readFile(new URL("../" + path, import.meta.url));
const json = async (path) => JSON.parse(await read(path));
const registry = await json("data/flash-boards.json");
const { radios } = await json("data/flash-uv390.json");
const { releases } = await json("data/releases.json");

for (const [id, otherId] of [["mduv390-5w", "mduv390-10w"], ["mduv390-10w", "mduv390-5w"]]) {
	test(`${id} accepts only its own power and preserves the installed codec in keep mode`, async () => {
		const { flash } = radios.find((radio) => radio.id === id);
		const wrong = radios.find((radio) => radio.id === otherId).flash.fixed_options;
		assert.equal(flash.experimental, true);
		const release = releases.find((item) => item.board === id && item.variant === "full");
		const manifest = await json(release.manifest);
		const image = await read(release.image);
		assert.equal(manifest.image.sha256, release.sha256);
		assert.equal(manifest.codec.included, false);
		const board = await verify(manifest, image, registry, flash.board, flash.fixed_options);
		await assert.rejects(verify(manifest, image, registry, flash.board, wrong), /must declare POWER=/);
		await assert.rejects(verify({ ...manifest, build_options: {} }, image, registry, flash.board, flash.fixed_options),
			/must declare POWER=/);
		const plan = makePlan(board, segments(manifest, image), KEEP);
		assert.deepEqual(plan.erase.map((sector) => sector.index), manifest.sectors);
		assert.ok(plan.erase.every((sector) => !manifest.codec.sectors.includes(sector.index)));
	});
}
