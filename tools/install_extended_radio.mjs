// SPDX-License-Identifier: GPL-3.0-or-later
// Run from the flasher root after "gh run download RUN_ID -D DIR".
// node tools/install_extended_radio.mjs DIR
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { verify } from "../static/js/flasher/manifest.js";

const directory = process.argv[2];
assert.ok(directory, "Specify the directory of downloaded Extended radio images artifacts");
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const { radios } = json("data/radios.json");
const registry = json("data/flash-boards.json");
Object.assign(registry.boards, json("data/flash-dm36.json").boards);
const workflow = readFileSync(".github/workflows/extended-radio.yml", "utf8");
const catalog = {};
const files = new Map();
const output = "firmware/extended-radio";
const sources = new Set();

for (const [profile, suffix] of [["extended-fm", "-xfm"], ["extended-tx", "-xtx"]]) {
	catalog[profile] = {};
	for (const id of ["dm32", "dm36", "mduv390-5w", "mduv390-10w"]) {
		const { flash } = radios.find((r) => r.id === id);
		const folder = join(directory, profile + "-" + flash.board);
		const power = flash.fixed_options?.POWER;
		const matches = readdirSync(folder).filter((name) => name.startsWith("rfoundry-") && name.endsWith(suffix + ".json"))
			.filter((name) => json(join(folder, name)).build_options?.POWER === power);
		assert.equal(matches.length, 1, id);
		const [name] = matches;
		const raw = readFileSync(join(folder, name));
		const m = JSON.parse(raw);
		const source = workflow.match(new RegExp(`- board: ${flash.board}\\s+repo: ([\\w-]+)\\s+commit: ([a-f0-9]{40})`));
		assert.equal(m.git_full, source[2]);
		assert.equal(m.version, (power ? "uv390-" : "") + m.git_full.slice(0, 8) + suffix);
		assert.equal(m.variant, "full");
		for (const feature of ["LANG_ES", "FM", "DMR", "P25", "NXDN", "YSF", "M17", "DSTAR"])
			assert.ok(m.features.split(",").includes(feature), `${id} missing ${feature}`);
		assert.equal(m.codec.included, false);
		assert.equal(m.image.file, name.replace(/\.json$/, ".bin"));
		const image = readFileSync(join(folder, m.image.file));
		await verify(m, image, registry, flash.board, flash.fixed_options);
		sources.add(`https://github.com/donttellmeimcute/${source[1]}/tree/${m.git_full}`);
		const manifest = output + "/" + name;
		const binary = output + "/" + m.image.file;
		files.set(manifest, raw);
		files.set(binary, image);
		catalog[profile][id] = { board: id, variant: m.variant, version: m.version, git_full: m.git_full,
			manifest, image: binary, size: image.length, sha256: m.image.sha256 };
	}
}

// Only replace the catalog after verifying the complete set with the browser's own checks.
mkdirSync(output, { recursive: true });
for (const [filename, bytes] of files) writeFileSync(filename, bytes);
writeFileSync(output + "/SOURCE.txt", [
	"Corresponding source for the extended radio images", ...sources, "",
	"Build recipe and the FM-only DM32 stack adjustment in this repository",
	".github/workflows/extended-radio.yml", "tools/dm32-extended-stack.patch",
	"Licenses and notices in firmware/LICENSES, firmware/dm32, firmware/dm36 and firmware/uv390.", "",
].join("\n"));
writeFileSync("data/extended-radio.json", JSON.stringify(catalog, null, 2) + "\n");
