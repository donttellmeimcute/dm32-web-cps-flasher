// SPDX-License-Identifier: GPL-3.0-or-later
// RT-950 Pro 1.50e. File import follows Hertzz58's tools/encrypt_btf.py.
// This adapter reads only the Si4732 records in recognized owner-provided
// updates. No OEM patch, user files, credentials or profile are distributed.
import { fromArchive, URL_ETSI, BODY } from "../../static/js/flasher/tetratables.js?v=2f46118023";
export { URL_ETSI };

const baseUrl = new URL('./rosa/1.50e/', import.meta.url);
const ssbDigest = '343076b9e4726056e8db469834f2610e5683095bf19b41674eb5d5bf0fa3dc9f';
const patchLength = 15832;

// Each translation links at different offsets. Keep its BTF, sources and layout together.
const editions = {
  es: {
    prefix: '', name: 'RT950-Pro-Rosa-1.50e.btf', source: 'Fuentes-Rosa-1.50e.zip',
    slot: 533824, finalSize: 562176, webSize: 546816, layoutSize: 375906,
    webTables: 522292, ssbTables: 522276,
    webDigest: '27458ba38c012db90d57e90c29ed82398a9592804119b306cf3d638946606f25',
    layoutDigest: '5685adc909eb4f53b19832098493d98cd6c62691b3105e04bfdba9df4ed44d04',
    finalDigest: '37d87bcd580ddef844567a4cc36a54b663a2d3a3fd47f43987e83b862729f5b7',
    voiceWeb: 'e4d5e0b5a22d5baa3f76750745a9131c17d336733add64ff3e15829cd96e2482',
    voiceSSB: 'e2c793a0f51085b56038fd7efa70a76904f22c910f03c78d556ef2c9dad2f610',
  },
  en: {
    prefix: 'en/', name: 'RT950-Pro-Rosa-1.50e-en.btf', source: 'Fuentes-Rosa-1.50e.zip',
    slot: 532564, finalSize: 561152, webSize: 545792, layoutSize: 375216,
    webTables: 521024, ssbTables: 521016,
    webDigest: '4c9717fc0c99f57c604a88ff7f63ebea38fff850ae4569cd618d64de25841f54',
    layoutDigest: 'b53acbaf9b8014ec2223288f0c20e7a9f541b0d4e478e081848d4f9b4e89dee5',
    finalDigest: 'a462eb87c789369216ee14417b1f747120d517a368230e80128e7e0840fde042',
    voiceWeb: '069b712e9ef70d55916f223b812d808a72cb4423902b1318a1cc7e119adda465',
    voiceSSB: '6e66bb8f6e8744dc16fc133de82c1ad96631f742e5ee9f4b6a175e28e723236a',
  },
};

function edition(language) {
  if (!Object.hasOwn(editions, language)) throw new Error('Unknown Rosa language');
  return editions[language];
}

export function sourceURL(language) {
  const { source } = edition(language);
  return new URL('../' + source, baseUrl);
}

// Offsets in the logical firmware, checked against the original reader.
// A matching file name or a model string alone is never sufficient.
const updates = new Map([
  ['fc8f7c2b60d58a21505dea88bf6e2a637e5147e67236f2efc738a528fd5ad640', 166848], // 0.15
  ['aacca8fd2024c58f3d76b25f3c5d9748b7dce81dc41a8eb35510691913519757', 168680], // 0.18
  ['faece86cbbde21e87f1671e5d873c8bd4827713ce4f9e96df500a757df070e06', 171584], // 0.21
  ['33109a62b4c803800a0aef2ea81df246c274838fb46d41ea90111c9f9ade227e', 166048], // 0.27
]);

async function digest(data) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(hash, n => n.toString(16).padStart(2, '0')).join('');
}

function invalid(es, en) {
  throw new Error(document.documentElement.lang === 'es' ? es : en);
}

async function asset(name, size, expected) {
  // The URL never depends on the user file or any value read from the radio.
  // Each edition uses the same path. Keep prior service-worker entries separate,
  // including the .ssb-layout file that the installed PWA may read cache-first.
  const url = new URL(name, baseUrl);
  url.searchParams.set('sha256', expected);
  const response = await fetch(url, {
    credentials: 'omit', mode: 'same-origin', redirect: 'error', cache: 'no-store',
    referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) invalid('No se pudo descargar Rosa 1.50e.', 'Rosa 1.50e download failed.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== size || await digest(bytes) !== expected)
    invalid('La descarga no coincide con la versión verificada.', 'Release integrity check failed.');
  return bytes;
}

const web = new Map();
export async function webImage(language = 'es') {
  const { prefix, name, webSize, webDigest } = edition(language);
  if (!web.has(language)) web.set(language, await asset(prefix + name, webSize, webDigest));
  return web.get(language).slice();
}

// The original upload is already gone. Keep only a temporary copy of the
// verified patch while the caller clears the old image and loads another.
export function copyPatch(image, language) {
  const { slot } = edition(language);
  return image.slice(slot, slot + patchLength);
}

async function ownerPatch(file) {
  const reject = () => invalid('Elige un .BTF original sin modificar de la RT-950 Pro (V0.15, V0.18, V0.21 o V0.27).',
                              'Choose an unmodified RT-950 Pro .BTF (V0.15, V0.18, V0.21 or V0.27).');
  if (!file || file.size < 1024 || file.size > 0xbd000) reject();
  const stock = new Uint8Array(await file.arrayBuffer());
  const patch = new Uint8Array(patchLength);
  try {
    const offset = updates.get(await digest(stock));
    if (offset === undefined || new TextDecoder().decode(stock.subarray(992, 1004)) !== 'RT-950      ') reject();

    // Standard BTF records. The file itself supplies its format metadata.
    // Import only the known record range and leave reserved bytes as-is.
    const start = offset + 1024;
    for (let i = 0; i < patch.length; i++) {
      const at = start + i;
      const value = stock[at];
      const column = at % 16;
      const row = (at >> 4) & 7;
      const shift = column < 8 ? row : (8 - row) % 8;
      const entry = stock[1024 + column];
      const rotated = ((entry << shift) | (entry >>> (8 - shift))) & 255;
      const decoded = value ^ rotated;
      patch[i] = (value === 0 || value === 255 || decoded === 0 || decoded === 255) ? value : decoded;
    }
    return patch;
  } finally {
    stock.fill(0);
  }
}

export async function withOwnerSSB(file, language = 'es') {
  const { prefix, slot, finalSize, finalDigest, layoutSize, layoutDigest } = edition(language);
  const patch = file instanceof Uint8Array ? file : await ownerPatch(file);
  try {
    if (patch.length !== patchLength || await digest(patch) !== ssbDigest)
      invalid('No se pudo verificar el parche SSB.', 'SSB patch verification failed.');
    const base = await webImage(language);
    const layout = await asset(prefix + 'rosa.ssb-layout', layoutSize, layoutDigest);
    const view = new DataView(layout.buffer);
    const body = new Uint8Array(finalSize - patchLength).fill(255);
    // Both BTF files end on a 1 KiB block boundary. Removing the SSB
    // slot can leave a shorter body. Only discard verified 0xff padding.
    if (base.subarray(body.length).some(byte => byte !== 0xff))
      invalid('El tamaño de la imagen no es válido.', 'Invalid image size.');
    body.set(base.subarray(0, body.length));
    if (new TextDecoder().decode(layout.subarray(0, 8)) !== 'RT950R44')
      invalid('Formato de datos incorrecto.', 'Invalid layout.');
    let end = 0;
    for (let cursor = 8; cursor < layout.length;) {
      const pos = view.getUint32(cursor, true);
      const count = view.getUint16(cursor + 4, true);
      cursor += 6;
      if (!count || pos < end || pos + count > body.length || cursor + count > layout.length)
        invalid('Datos de instalación no válidos.', 'Invalid installation data.');
      body.set(layout.subarray(cursor, cursor + count), pos);
      end = pos + count;
      cursor += count;
    }
    const merged = new Uint8Array(finalSize);
    merged.set(body.subarray(0, slot));
    merged.set(patch, slot);
    merged.set(body.subarray(slot), slot + patchLength);
    if (await digest(merged) !== finalDigest) {
      merged.fill(0);
      invalid('Falló la verificación de la imagen SSB.', 'SSB image verification failed.');
    }
    return merged;
  } finally {
    patch.fill(0);
  }
}

// All boards use the same archive reader and the same ETSI codebooks.
// Keep accepting the exact block produced by tools/tetra_tables.py. Neither
// the owner's archive nor its extracted contents are sent to a server.
const tableSize = 16 + BODY;
const tableSHA256 = '8f0177e06420ccd4c50dbb9d47c6614ce6c4494789b11cd468489adba7910306';

async function voiceBlock(file) {
  const reject = () => invalid('Elige el ZIP original de ETSI (1.3.3 o 1.3.1) o un tetra_tables.bin válido.',
                              'Choose the original ETSI ZIP (1.3.3 or 1.3.1) or a valid tetra_tables.bin.');
  if (!file || !Number.isSafeInteger(file.size) || file.size < tableSize || file.size > 2 * 1024 * 1024) reject();
  const input = new Uint8Array(await file.arrayBuffer());
  let block;
  try {
    if (input.length !== file.size) reject();
    // fromArchive checks the archive SHA-256 before opening any entry.
    if (input.length === tableSize) block = input.slice();
    else {
      if (typeof DecompressionStream === 'undefined')
        invalid('Actualiza el navegador o elige un tetra_tables.bin.', 'Update your browser or choose tetra_tables.bin.');
      try { block = await fromArchive(input); }
      catch { reject(); }
    }
    if (block.length !== tableSize || await digest(block) !== tableSHA256) reject();
    return block;
  } catch (error) {
    block?.fill(0);
    throw error;
  } finally {
    input.fill(0);
  }
}

export async function withVoice(image, file, language, ssb) {
  const cfg = edition(language);
  const reject = () => invalid('Las tablas de voz no coinciden con esta imagen de Rosa.',
                              'The voice tables do not match this Rosa image.');
  const block = await voiceBlock(file);
  try {
    if (await digest(image) !== (ssb ? cfg.finalDigest : cfg.webDigest)) reject();
    const result = image.slice();
    result.set(block, ssb ? cfg.ssbTables : cfg.webTables);
    if (await digest(result) !== (ssb ? cfg.voiceSSB : cfg.voiceWeb)) {
      result.fill(0);
      reject();
    }
    return result;
  } finally {
    block.fill(0);
  }
}
