// SPDX-License-Identifier: GPL-3.0-or-later
// RT-950 Pro 1.50d. File import follows Hertzz58's tools/encrypt_btf.py.
// This adapter reads only the Si4732 records in recognized owner-provided
// updates. No OEM patch, user files, credentials or profile are distributed.
const baseUrl = new URL('./rosa/1.50d/', import.meta.url);
const ssbDigest = '343076b9e4726056e8db469834f2610e5683095bf19b41674eb5d5bf0fa3dc9f';
const patchLength = 15832;

// Each translation links at different offsets. Keep its BTF, sources and layout together.
const editions = {
  es: {
    prefix: '', name: 'RT950-Pro-Rosa-1.50d.btf', source: 'Fuentes-Rosa-1.50d.zip',
    slot: 474132, finalSize: 501760, webSize: 485376, layoutSize: 300514,
    webTables: 464248, ssbTables: 464256,
    webDigest: '8e16d02c1dc74d92bb4ffa2616d346d5b838731dade7eddcbda2efff56432798',
    layoutDigest: '0c8f401ea13de814d4d3d66f031eab1a9b1d6a8f6665c8a5286d406a587d00b0',
    finalDigest: '862a7731c2a1962ba25997d6a218a33bbf5c70eaa8bb4ee68693ffd45ad8354b',
    voiceWeb: '10a9089cd92d5e4815a9344ee220c437cd27a6dca1e777eb25a084e17e2715af',
    voiceSSB: 'f88274dd7545a3c908cb747c4d2484ab2f267805f9721434bf02b68f51f55040',
  },
  en: {
    prefix: 'en/', name: 'RT950-Pro-Rosa-1.50d-en.btf', source: 'Fuentes-Rosa-1.50d.zip',
    slot: 472952, finalSize: 500736, webSize: 484352, layoutSize: 299324,
    webTables: 463068, ssbTables: 463076,
    webDigest: '4edb1329647367fa45005c14c5b0803a5783114473f778feb63092bb4a898db6',
    layoutDigest: '252a3dc5e01bb8ea313e32c14181921897ef2f2883ca94f1b5d5b287b02fa8a3',
    finalDigest: 'edf1e26b5d09b6b9ecb46f13f33e7f2daf8b1876576f9701370505206123afb2',
    voiceWeb: '43183118a5d6dd44a65934c92efab44aad2dd9f7d88b60407abcef79337d04dc',
    voiceSSB: '3a5a3afbc40bd36fce9a3b73e2d8f0a2b22a5ac727289312d74efcf23e9ab774',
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
  const response = await fetch(new URL(name, baseUrl), {
    credentials: 'omit', mode: 'same-origin', redirect: 'error', cache: 'no-store',
    referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) invalid('No se pudo descargar Rosa 1.50d.', 'Rosa 1.50d download failed.');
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

// Optional user-supplied speech codebooks. Only a complete, verified local
// table block can be placed in a specific, hash-pinned Rosa build.
export async function withVoice(image, file, language, ssb) {
  const cfg = edition(language);
  const reject = () => invalid('Comprueba el archivo tetra_tables.bin.', 'Check your tetra_tables.bin file.');
  if (file.size !== 8976) reject();
  const block = new Uint8Array(await file.arrayBuffer());
  try {
    if (await digest(block) !== '8f0177e06420ccd4c50dbb9d47c6614ce6c4494789b11cd468489adba7910306') reject();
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
