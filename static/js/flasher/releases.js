// SPDX-License-Identifier: MIT

const SYNCED_RELEASE_ROOT = "https://raw.githubusercontent.com/donttellmeimcute/dm32-web-cps-flasher/main/";

export async function loadReleaseCatalog(root, fresh = false) {
	// The main branch can have an updated image for one model while Pages still serves the previous deployment.
	const local = ["localhost", "127.0.0.1", "[::1]"].includes(globalThis.location?.hostname);
	const sources = local ? [root] : [root, SYNCED_RELEASE_ROOT];
	const results = await Promise.allSettled(sources.map(async (releaseRoot) => {
		const query = fresh ? `?check=${Date.now()}` : "";
		const res = await fetch(`${releaseRoot}data/releases.json${query}`, {
			cache: fresh || releaseRoot === SYNCED_RELEASE_ROOT ? "no-store" : "default",
			signal: AbortSignal.timeout(4500),
		});
		if (!res.ok) throw new Error(`releases.json: HTTP ${res.status}`);
		const { releases } = await res.json();
		if (!Array.isArray(releases)) throw new Error("Invalid firmware catalog");
		return { releases, releaseRoot };
	}));
	const catalogs = results.filter((result) => result.status === "fulfilled").map((result) => result.value);
	if (!catalogs.length) throw results[0].reason;

	const latest = new Map();
	for (const { releases, releaseRoot } of catalogs) {
		const byRadio = new Map();
		for (const release of releases) {
			if (!byRadio.has(release.board)) byRadio.set(release.board, []);
			byRadio.get(release.board).push(release);
		}
		for (const [radio, presets] of byRadio) {
			// Keep a model's presets and their download origin together. Identical catalogs favor Pages.
			const time = (presets.find((preset) => !preset.variant || preset.variant === "full") ?? presets[0]).git_time || 0;
			const current = latest.get(radio);
			if (!current || time > current.time || (time === current.time && presets.length > current.presets.length)) {
				latest.set(radio, { time, presets, releaseRoot });
			}
		}
	}
	return [...latest.values()].flatMap(({ presets, releaseRoot }) =>
		presets.map((preset) => ({ ...preset, releaseRoot })));
}
