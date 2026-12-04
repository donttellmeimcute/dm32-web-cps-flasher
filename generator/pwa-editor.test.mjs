// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";

test("a worker takeover keeps an open editor alive and refreshes other pages once", async () => {
	for (const editor of [true, false]) {
		const worker = new EventTarget();
		let registered, reloads = 0;
		worker.register = async (path) => { registered = path; };
		Object.defineProperty(globalThis, "navigator", { configurable: true, value: { serviceWorker: worker } });
		globalThis.window = Object.assign(new EventTarget(), {
			isSecureContext: true, matchMedia: () => ({ matches: false }),
		});
		globalThis.document = {
			body: { dataset: { root: "../" } }, querySelectorAll: () => [],
			getElementById: (id) => id === "editor" && editor ? {} : null,
		};
		globalThis.location = { host: "localhost", reload: () => { reloads++; } };

		await import("../static/js/pwa.js?editor=" + editor);
		assert.equal(registered, "../sw.js");
		worker.dispatchEvent(new Event("controllerchange"));
		worker.dispatchEvent(new Event("controllerchange"));
		assert.equal(reloads, editor ? 0 : 1);
	}
});
