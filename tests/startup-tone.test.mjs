// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { test } from "node:test";
import { decode, empty, encode, validate } from "../static/js/codeplug/model.js";
import { decodeArea, getValue } from "../static/js/codeplug/kv.js";

test("speaker-only startup sequence is opt-in, survives a round trip and can be cleared", () => {
 const m = empty();
 assert.equal(m.general.sigStartup ?? null, null);
 const tone = { dmr: 2, fm: 2, hz: [800,0,1200,0,0,0,0,0,0,0], ms: [50,20,50,0,0,0,0,0,0,0] };
 m.general.sigStartup = tone;
 const image = encode(m);
 assert.equal(getValue(decodeArea(image.bytes).entries, 12).length, 32);
 const reopened = decode(image);
 assert.deepEqual(reopened.general.sigStartup, tone);
 reopened.general.sigStartup.fm = 4;
 assert.ok(validate(reopened).some(e => e.field === "sigStartup"));
 reopened.general.sigStartup = null;
 assert.equal(decode(encode(reopened)).general.sigStartup, null);
});
