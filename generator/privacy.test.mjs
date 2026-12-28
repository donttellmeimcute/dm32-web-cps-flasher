// SPDX-License-Identifier: MIT
// Run against the finished site, not the upstream editor archive.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");
const digest = path => createHash("sha256").update(read(path)).digest("hex").slice(0, 10);
const origin = "https://donttellmeimcute.github.io";
const app = read("static/js/flasher/app.js");
const worker = read("sw.js");

function button(node = {}) {
    const listeners = new Map();
    return {
        parentElement: { hidden: true }, dataset: { success: "OK", failure: "Error" },
        addEventListener(type, fn, opts) { listeners.set(type, { fn, once: !!opts?.once }); },
        async click() {
            const handler = listeners.get("click");
            if (!handler || this.disabled) return;
            if (handler.once) listeners.delete("click");
            await handler.fn();
        },
        ...node,
    };
}

function visit({ navigator = {}, search = "", host = origin } = {}) {
    const optIn = button(), status = {}, requests = [];
    const document = {
        documentElement: { lang: "es" },
        getElementById: id => ({ "count-once": optIn, "count-result": status })[id],
    };
    vm.runInNewContext(read("static/js/visit-counter.js"), {
        document, navigator, location: { origin: host, search }, URLSearchParams, AbortSignal,
        fetch: async (url, options) => { requests.push({ url, options }); return { ok: true }; },
    });
    return { optIn, status, requests };
}

test("no visit on load, one explicit action, no country, cookies, referrer or payload", async () => {
    const { optIn, status, requests } = visit();
    assert.equal(requests.length, 0);
    await optIn.click();
    await optIn.click();
    assert.equal(status.textContent, "OK");
    assert.deepEqual(requests.map(r => r.url.split("/").at(-1)), ["page-views", "language-es"]);
    for (const { url, options } of requests) {
        assert.equal(new URL(url).origin, "https://abacus.jasoncameron.dev");
        assert.equal(options.referrerPolicy, "no-referrer");
        assert.equal(options.credentials, "omit");
        assert.equal(options.redirect, "error");
        assert.equal(options.body, undefined);
    }
});

test("do not count on private signals, reporting opt-out or local copies", async () => {
    for (const args of [{ navigator: { globalPrivacyControl: true } }, { navigator: { doNotTrack: "1" } },
        { search: "?reporting=0" }, { host: "http://localhost" }]) {
        const { optIn, requests } = visit(args);
        assert.ok(optIn.parentElement.hidden);
        await optIn.click();
        assert.equal(requests.length, 0);
    }
});

test("the supporter list is separate, on demand and renders plain display names", async () => {
    const trigger = button(), status = {}, names = [], requests = [];
    const panel = { querySelector: s => s === "ul" ? { append: li => names.push(li.child.textContent) } : status };
    const document = {
        getElementById: id => id === "show-supporters" && trigger, querySelector: () => panel,
        documentElement: { lang: "en" }, createElement: () => ({ append(node) { this.child = node; } }),
    };
    vm.runInNewContext(read("static/js/kofi-supporters.js"), {
        document, location: { origin }, AbortSignal,
        fetch: async (url, opts) => {
            requests.push([url, opts.credentials, opts.referrerPolicy]);
            return { ok: true, json: async () => ({ supporters: [" <b>test</b>", "<b>test</b>", "a@example.org", null] }) };
        },
    });
    assert.deepEqual(requests, []);
    await trigger.click();
    assert.deepEqual(requests, [["https://dm32-kofi-supporters.rkurogata.workers.dev/supporters", "omit", "no-referrer"]]);
    assert.deepEqual(names, ["<b>test</b>"]);
});

test("flasher has no upload or remote build lookup and attaches no binary by default", () => {
    assert.doesNotMatch(app, /api\.radiofoundry|builds\/match|sendBeacon|method:\s*["'](?:POST|PATCH|PUT)/);
    assert.equal(JSON.parse(read("data/site.json")).reports.sentry_dsn, "");
    const S = { picked: {}, stockRead: {}, lastBackup: {}, readoutBytes: new Uint8Array([1]) };
    for (const f of [S.picked, S.stockRead, S.lastBackup]) f.data = S.readoutBytes;
    const src = app.match(/function reportAttachments\(\) \{[\s\S]*?\n\}/)[0];
    const files = vm.runInNewContext(src + "\nreportAttachments()", { S, t: k => k });
    assert.equal(files.length, 4);
    assert.ok(files.every(f => !f.checked));
});

test("data removal requires confirmation, respects other keys and separates recovery from drafts", async () => {
    const stores = [], status = {};
    const buttons = ["preferences", "draft", "recovery"].map(erase =>
        button({ dataset: { erase }, parentElement: { querySelector: () => status } }));
    let accepted = false;
    const keys = ["unrelated", "rfoundry-radioid-api-key", "rfoundry-key-dm32", "rfoundry-theme"];
    const storage = {
        get length() { return keys.length; }, key: i => keys[i],
        removeItem(key) { keys.splice(keys.indexOf(key), 1); },
    };
    const indexedDB = {
        open(name) {
            const req = { result: {
                close() {},
                transaction(store, mode) {
                    assert.equal(mode, "readwrite");
                    const tx = { objectStore: () => ({ clear() {
                        stores.push([name, store]);
                        queueMicrotask(() => tx.oncomplete());
                    } }) };
                    return tx;
                },
            } };
            queueMicrotask(() => req.onsuccess());
            return req;
        },
    };
    vm.runInNewContext(read("static/js/privacy.js"), {
        document: { querySelectorAll: () => buttons, body: { dataset: { success: "OK", failure: "Error" } } },
        localStorage: storage, sessionStorage: { length: 0 }, indexedDB, window: { confirm: () => accepted },
    });
    for (const b of buttons) await b.click();
    assert.equal(keys.length, 4);
    assert.deepEqual(stores, []);
    accepted = true;
    await buttons[0].click();
    assert.deepEqual(keys, ["unrelated", "rfoundry-key-dm32"]);
    await buttons[1].click();
    assert.deepEqual(stores, [["rfoundry-codeplug-editor", "draft"]]);
    await buttons[2].click();
    assert.deepEqual(keys, ["unrelated"]);
    assert.deepEqual(stores[1], ["rfoundry-flasher", "codecs"]);
    assert.equal(status.textContent, "OK");
    indexedDB.open = () => { throw new Error("Storage blocked"); };
    await buttons[1].click();
    assert.equal(status.textContent, "Error");
});

test("offline worker never removes another project's cache or stores private URL parameters", async () => {
    const handlers = {}, deleted = [], writes = [];
    const scope = origin + "/dm32-web-cps-flasher/";
    const self = { registration: { scope }, clients: { claim() {} }, addEventListener: (k, fn) => { handlers[k] = fn; } };
    const caches = {
        keys: async () => ["dm32-site-0000000000", "unrelated", "dm32-site-foreign"],
        delete: k => deleted.push(k),
        open: async () => ({ match: async () => undefined, put: async key => { writes.push(key.url); } }),
    };
    vm.runInNewContext(worker, { self, caches, location: { origin }, URL, Request, fetch: async () => new Response("ok") });
    let pending;
    handlers.activate({ waitUntil: p => { pending = p; } });
    await pending;
    assert.deepEqual(deleted, ["dm32-site-0000000000"]);
    for (const [path, mode] of [["flash/?private=1", "navigate"], ["data/site.json?token=1", "cors"],
        ["../other/page", "cors"], ["flash/", "navigate"]]) {
        handlers.fetch({ request: { url: new URL(path, scope).href, method: "GET", mode }, respondWith: p => { pending = p; } });
        await pending;
    }
    assert.deepEqual(writes, [scope + "flash/index.html"]);
});

test("all five languages expose a cached privacy page and the expected script versions", () => {
    for (const lang of ["", "en/", "ja/", "ko/", "ru/"]) {
        const path = lang + "privacy/index.html";
        const policy = read(path);
        assert.ok(worker.includes('"' + path + '"'));
        for (const key of ["preferences", "draft", "recovery"]) assert.ok(policy.includes('data-erase="' + key + '"'));
        const flash = read(lang + "flash/index.html");
        assert.ok(flash.includes('data-privacy-link href="../privacy/index.html"'));
        assert.ok(flash.includes('id="count-once"'));
        assert.ok(flash.includes('id="show-supporters"'));
        assert.match(flash, /Content-Security-Policy/);
        assert.doesNotMatch(flash, /country\.is|api\.radiofoundry|flash\.log\.reports_kept/i);
        for (const script of ["flasher/app", "visit-counter", "kofi-supporters"]) {
            const file = "static/js/" + script + ".js";
            assert.ok(flash.includes(file + "?v=" + digest(file)));
        }
    }
});
