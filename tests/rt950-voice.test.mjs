// SPDX-License-Identifier: GPL-3.0-or-later
// Optional full test on staged releases: set RFOUNDRY_ETSI_ZIP to the user's local archive.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { withVoice, URL_ETSI } from '../flash/rt950/rosa.js';
import { fromArchive, URL_ETSI as sharedURL } from '../static/js/flasher/tetratables.js';

const lang = { documentElement: { lang: 'en' } };
const directory = new URL('../flash/rt950/rosa/1.50e/', import.meta.url);
const archive = process.env.RFOUNDRY_ETSI_ZIP;

test('RT-950 uses the shared archive and rejects unknown, damaged and oversized input', async () => {
  assert.equal(URL_ETSI, sharedURL);
  globalThis.document = lang;
  const image = new Uint8Array(516096);
  try {
    for (const file of [null, new Blob(), new Blob([new Uint8Array(8976)]),
      new Blob([new Uint8Array(829857)]), { size: 3 * 1024 * 1024, arrayBuffer: assert.fail }]) {
      await assert.rejects(withVoice(image, file, 'es', false), /ETSI ZIP/);
      assert.ok(image.every(b => b === 0));
    }
  } finally {
    delete globalThis.document;
  }
});

test('RT-950 web images receive precisely the same tables as the other boards',
  { skip: !archive || !existsSync(directory) }, async () => {
    const source = readFileSync(archive);
    const tables = await fromArchive(new Uint8Array(source));
    globalThis.document = lang;
    try {
      for (const [language, name] of [['es', 'RT950-Pro-Rosa-1.50e.btf'], ['en', 'en/RT950-Pro-Rosa-1.50e-en.btf']]) {
        const raw = new Uint8Array(readFileSync(new URL(name, directory)));
        const original = raw.slice();
        const a = await withVoice(raw, new Blob([source]), language, false);
        const b = await withVoice(raw, new Blob([tables]), language, false);
        assert.deepEqual(raw, original);
        assert.deepEqual(a, b);
        assert.ok(Buffer.from(a).includes(tables));
        await assert.rejects(withVoice(raw, new Blob([source]), language, true), /match/);
      }
    } finally {
      delete globalThis.document;
    }
  });
