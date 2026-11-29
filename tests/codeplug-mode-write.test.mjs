import assert from "node:assert/strict";
import { KV_ADDR, KV_SIZE, putArea, decodeArea, getValue, areaForWrite } from "../static/js/codeplug/kv.js";

const tagKeys = [0x0400, 0x0401];
const tags = [
  { key: tagKeys[0], value: Uint8Array.of(9, 255, 0x12, 0x34, 1, 0) },
  { key: tagKeys[1], value: Uint8Array.of(6, 255, 0x56, 0x78, 1, 0) },
];
const own = { key: 0x7001, value: Uint8Array.of(3, 7) };
const blank = () => new Uint8Array(KV_ADDR + KV_SIZE).fill(255);
const image = (entries) => { const b = blank(); putArea(b, entries); return b; };
const source = image(tags);
const target = image([own]);
const reopened = source.slice();
areaForWrite(reopened, target, source, { forceKeys: tagKeys });
for (const t of tags) assert.deepEqual(getValue(decodeArea(reopened).entries, t.key), t.value);
assert.deepEqual(getValue(decodeArea(reopened).entries, own.key), own.value);
const sameRadio = source.slice();
areaForWrite(sameRadio, target, source);
assert.deepEqual(sameRadio, target);
const emptyTarget = source.slice();
areaForWrite(emptyTarget, blank(), source, { forceKeys: tagKeys });
for (const t of tags) assert.deepEqual(getValue(decodeArea(emptyTarget).entries, t.key), t.value);
const newer = target.slice();
newer[KV_ADDR + 4] = 2;
assert.throws(() => areaForWrite(source.slice(), newer, source, { forceKeys: tagKeys }), RangeError);
console.log("PASS: reopened D-STAR/YSF tags, unrelated target data, same-radio merge, blank and newer areas");
