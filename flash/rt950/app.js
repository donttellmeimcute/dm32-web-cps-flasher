import { render } from "./text.js";
import { selector } from "../radtel.js";
const BAUD_RATE = 115200;
const BLOCK_SIZE = 1024;
const IMAGE_HEADER_OFFSET = 992;
const IMAGE_HEADER_SIZE = 32;
const ACK_SEQUENCE = 0x06;
const START = 0xaa;
const END = 0x55;

const command = { identify: 0x0a, imageHeader: 0x02, blockCount: 0x04, block: 0x03, finish: 0x45 };
const elements = Object.fromEntries(['firmware-file', 'experimental-button', 'file-details', 'connect-button', 'disconnect-button', 'connection-status', 'flash-button', 'progress', 'progress-label', 'activity-log', 'clear-log-button'].map((id) => [id, document.getElementById(id)]));

let port;
let connecting = false;
let firmware;
let busy = false;
let loading = false;
let pendingBytes = new Uint8Array();
let words;
const isES = () => document.documentElement.lang === 'es';
const choice = selector("rt950", () => {
  elements['firmware-file'].value = '';
  selectFirmware(null, null);
}, code => {
  words = render(code);
  const copy = {
    en: ['Experimental firmware notes', 'Close the CPS. Turn on the radio in Update mode and connect the USB cable.', 'Install on the RT-950 Pro?', 'This replaces the firmware. Keep the cable connected until the radio restarts.', 'Cancel', 'Install'],
    es: ['Detalles de la versión experimental', 'Cierra el CPS y conecta el cable USB. Enciende la radio en modo Update.', '¿Instalar en la RT-950 Pro?', 'Se reemplazará el firmware. Mantén la radio encendida y el cable conectado hasta el reinicio.', 'Cancelar', 'Instalar'],
    ja: ['試験版の詳細', 'CPSを終了し、無線機をUpdateモードで起動してUSBで接続します。', 'RT-950 Proにインストールしますか？', 'ファームウェアを上書きします。再起動まで接続を維持してください。', 'キャンセル', 'インストール'],
    ko: ['실험 버전 세부 정보', 'CPS를 닫고 Update 모드에서 무전기를 켠 후 USB로 연결하세요.', 'RT-950 Pro에 설치할까요?', '펌웨어를 덮어씁니다. 재시작할 때까지 연결을 유지하세요.', '취소', '설치'],
    ru: ['Об экспериментальной версии', 'Закройте CPS. Включите режим Update и подключите кабель USB.', 'Установить на RT-950 Pro?', 'Прошивка будет заменена. Не отключайте кабель до перезапуска.', 'Отмена', 'Установить'],
  }[code];
  ['note-title','connect-hint','confirm-title','caution','cancel','proceed'].forEach((id, i) => {
    document.getElementById(id).textContent = copy[i];
  });
  document.querySelectorAll('.step h2').forEach(node => {
    node.textContent = node.textContent.replace(/^\d+[.、]\s*/, '');
  });
  const [title, notices] = {
    en: ['Credits and licenses', 'Sources and notices'],
    es: ['Créditos y licencias', 'Fuentes y avisos de licencia'],
    ja: ['クレジットとライセンス', 'ソースとライセンス表記'],
    ko: ['제작진 및 라이선스', '소스 및 라이선스 고지'],
    ru: ['Авторы и лицензии', 'Исходный код и уведомления'],
  }[code];
  document.querySelector('#credits summary').textContent = title;
  document.querySelector('#credits p a').textContent = notices;
  const spanish = code === 'es';
  document.getElementById('private-label').textContent = spanish
    ? 'Abrir la última versión privada' : 'Open the latest private release';
  document.getElementById('private-help').textContent = spanish
    ? 'Requiere el instalador de Windows y una cuenta de GitHub autorizada. Desconecta el CPS antes de abrirlo.'
    : 'Requires the Windows companion and GitHub access. Disconnect the CPS first.';
  elements['file-details'].textContent = words[0];
  elements['progress-label'].textContent = words[1];
  if (!port) elements['connection-status'].textContent = words[2];
  if (!elements['activity-log'].textContent.includes("\n")) elements['activity-log'].textContent = words[3];
});

// A private release pins a local file without credentials or a remote asset URL.
const pin = new URLSearchParams(location.hash.slice(1)).get('sha256');
const note = document.getElementById('release-note');
if (pin !== null) {
  document.querySelector(".notes").hidden = true;
  note.hidden = false;
  note.textContent = document.documentElement.lang === 'es'
    ? 'Versión privada · Selecciona el archivo .btf descargado de la release. Se verificará en este navegador.'
    : 'Private release · Select the downloaded .btf file to verify it locally.';
  elements['experimental-button'].hidden = true;
  document.getElementById('private-release').hidden = true;
}
async function verifiedImage(buffer) {
  const data = new Uint8Array(buffer);
  if (data.length < 1024 || data.length > 0xbd000 ||
      new TextDecoder().decode(data.slice(992, 998)) !== 'RT-950')
    throw Error('Invalid RT-950 Pro .btf file');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const hash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
  if (pin !== null && hash !== pin.toLowerCase()) throw Error('SHA-256 mismatch');
  log('SHA-256 ' + hash);
  return data;
}

function log(message) {
  const timestamp = new Date().toLocaleTimeString();
  elements['activity-log'].textContent += `\n[${timestamp}] ${message}`;
  elements['activity-log'].scrollTop = elements['activity-log'].scrollHeight;
}

function crc16Xmodem(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

function makeFrame(commandId, sequence, payload = new Uint8Array()) {
  if (payload.length > 0xffff) throw new Error('Frame payload is too large.');
  const frame = new Uint8Array(6 + payload.length + 3);
  if (!Number.isInteger(sequence) || sequence < 0 || sequence > 0xffff) throw new Error('Frame sequence is out of range.');
  frame.set([START, commandId, sequence >> 8, sequence & 0xff, payload.length >> 8, payload.length & 0xff]);
  frame.set(payload, 6);
  const crc = crc16Xmodem(frame.subarray(1, 6 + payload.length));
  frame[6 + payload.length] = crc >> 8;
  frame[7 + payload.length] = crc & 0xff;
  frame[8 + payload.length] = END;
  return frame;
}

function concat(left, right) {
  const result = new Uint8Array(left.length + right.length);
  result.set(left); result.set(right, left.length);
  return result;
}

async function readExactly(length, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (pendingBytes.length < length) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error(`Timed out waiting for ${length} response bytes.`);
    const reader = port.readable.getReader();
    let timeout;
    try {
      const read = reader.read();
      const timeoutPromise = new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Timed out waiting for the radio response.')), remaining); });
      const { value, done } = await Promise.race([read, timeoutPromise]);
      if (done) throw new Error('Serial connection closed by the radio.');
      if (value) pendingBytes = concat(pendingBytes, value);
    } finally {
      clearTimeout(timeout);
      reader.releaseLock();
    }
  }
  const result = pendingBytes.slice(0, length);
  pendingBytes = pendingBytes.slice(length);
  return result;
}

async function expectAck(commandId) {
  let response = await readExactly(9);
  // Update mode may leave a bootloader beacon in the receive queue.
  for (let n=0; commandId===command.identify && response[1]===0x42 && n<32; n++) {
    if (response[0]!==START || response[8]!==END || response[4] || response[5] ||
        crc16Xmodem(response.subarray(1,6))!==((response[6]<<8)|response[7])) break;
    response = await readExactly(9);
  }
  if (response[0] !== START || response[8] !== END) throw new Error('Radio returned a malformed response frame.');
  const length = (response[4] << 8) | response[5];
  if (length !== 0 || response[1] !== commandId || response[2] !== 0 || response[3] !== ACK_SEQUENCE) throw new Error(`Radio rejected command 0x${commandId.toString(16).padStart(2, '0')}.`);
  const expectedCrc = crc16Xmodem(response.subarray(1, 6));
  const actualCrc = (response[6] << 8) | response[7];
  if (expectedCrc !== actualCrc) throw new Error('Radio response failed its CRC check.');
}

async function sendCommand(commandId, sequence, payload) {
  const writer = port.writable.getWriter();
  try { await writer.write(makeFrame(commandId, sequence, payload)); } finally { writer.releaseLock(); }
  await expectAck(commandId);
}

function showProgress(value) {
  elements.progress.value = value;
  document.getElementById('percent').textContent = value + '%';
  document.getElementById('lcd').textContent = value + '%';
  document.getElementById('lcd-fill').setAttribute('width', String(value));
}

function syncPanel() {
  document.body.toggleAttribute('data-ready', Boolean(firmware) && !loading);
  document.body.toggleAttribute('data-connected', Boolean(port));
  const dialog = document.getElementById('confirm');
  if ((!port || !firmware) && dialog.open) dialog.close('cancel');
}

function confirmFlash() {
  const dialog = document.getElementById('confirm');
  document.getElementById('confirm-image').textContent = elements['file-details'].textContent;
  dialog.returnValue = 'cancel';
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
    dialog.showModal();
  });
}

window.addEventListener('beforeunload', event => {
  if (busy) {
    event.preventDefault();
    event.returnValue = true;
  }
});


function updateControls() {
  syncPanel();
  choice.input.disabled = busy || loading;
  elements['firmware-file'].disabled = busy || loading;
  elements['experimental-button'].disabled = busy || loading;
  elements['connect-button'].disabled = connecting || Boolean(port) || busy;
  elements['disconnect-button'].disabled = !port || busy;
  elements['flash-button'].disabled = !port || !firmware || busy || loading;
}

async function selectFirmware(label, read) {
  if (busy || loading) return;
  firmware = undefined;
  document.body.removeAttribute('data-finished');
  document.body.removeAttribute('data-problem');
  showProgress(0);
  elements['progress-label'].textContent = words[1];
  if (!read) {
    elements['file-details'].textContent = words[0];
    updateControls();
    return;
  }
  loading = true;
  elements['file-details'].textContent = (isES() ? 'Cargando ' : 'Loading ') + label + '…';
  updateControls();
  try {
    firmware = await verifiedImage(await read());
    if (pin !== null) label = '✓ SHA-256 · ' + label;
    elements['file-details'].textContent = `${label} — ${firmware.length.toLocaleString()} bytes (${Math.ceil(firmware.length / BLOCK_SIZE)} ${isES() ? 'bloques' : 'blocks'})`;
    elements['progress-label'].textContent = isES() ? (port ? 'Listo para instalar.' : 'Conecta la radio para instalar.') : (port ? 'Ready to flash.' : 'Ready to flash after connecting the radio.');
  } catch (error) {
    document.body.setAttribute('data-problem','');
    elements['file-details'].textContent = (isES() ? 'Archivo rechazado. ' : 'Firmware selection failed. ') + error.message;
    log(`Firmware selection failed: ${error.message}`);
  } finally {
    loading = false;
    updateControls();
  }
}

async function disconnect() {
  if (!port) return;
  try { await port.close(); } catch (error) { log(`Disconnect warning: ${error.message}`); }
  port = undefined; pendingBytes = new Uint8Array();
  if (firmware && !busy && !document.body.hasAttribute('data-finished'))
    elements['progress-label'].textContent = document.documentElement.lang === 'es' ? 'Conecta la radio para instalar.' : 'Connect the radio first.';
  elements['connection-status'].textContent = words[2];
  updateControls();
}

async function flash() {
  if (!firmware || !port || busy || loading) return;
  const blocks = Math.ceil(firmware.length / BLOCK_SIZE);
  if (firmware.length < IMAGE_HEADER_OFFSET + IMAGE_HEADER_SIZE || blocks > 0x10000) {
    throw new Error(`Expected a .btf image between ${IMAGE_HEADER_OFFSET + IMAGE_HEADER_SIZE} and ${BLOCK_SIZE * 0x10000} bytes.`);
  }
  document.body.removeAttribute('data-finished');
  showProgress(0);
  busy = true; updateControls(); pendingBytes = new Uint8Array();
  try {
    log(document.documentElement.lang === 'es' ? 'Iniciando actualización de RT-950.' : 'Starting RT-950 bootloader session.');
    await sendCommand(command.identify, 0, new TextEncoder().encode('BOOTLOADER_V3'));
    await sendCommand(command.imageHeader, 0, firmware.slice(IMAGE_HEADER_OFFSET, IMAGE_HEADER_OFFSET + IMAGE_HEADER_SIZE));
    await sendCommand(command.blockCount, 0, new Uint8Array([(blocks - 1) >> 8, (blocks - 1) & 0xff]));
    for (let index = 0; index < blocks; index += 1) {
      // The bootloader takes full blocks; use erased flash bytes beyond EOF.
      const block = new Uint8Array(BLOCK_SIZE).fill(0xff);
      block.set(firmware.subarray(index * BLOCK_SIZE, (index + 1) * BLOCK_SIZE));
      await sendCommand(command.block, index, block);
      const percent = Math.round(((index + 1) / blocks) * 100);
      showProgress(Math.min(99,percent));
      elements['progress-label'].textContent = isES() ? `Bloque ${index+1} de ${blocks}.` : `Writing block ${index + 1} of ${blocks}.`;
    }
    await sendCommand(command.finish, 0, new Uint8Array());
    showProgress(100);
    document.body.setAttribute('data-finished','');
    elements['progress-label'].textContent = isES() ? 'Instalación completa. La radio se está reiniciando.' : 'Flash complete. The radio is restarting into the new firmware.';
    log(document.documentElement.lang === 'es' ? 'La radio confirmó la instalación.' : 'Flash complete. Finish acknowledged.');
  } finally { busy = false; updateControls(); }
}

elements['firmware-file'].addEventListener('change', ({ target }) => {
  const [file] = target.files;
  return selectFirmware(file?.name, file ? () => file.arrayBuffer() : null);
});

elements['experimental-button'].addEventListener('click', () => {
  if (busy || loading) return;
  elements['firmware-file'].value = '';
  return selectFirmware(choice.file(), choice.load);
});

elements['connect-button'].addEventListener('click', async () => {
  if (connecting || port || busy) return;
  connecting = true;
  updateControls();
  try {
    if (!('serial' in navigator)) throw new Error(document.documentElement.lang === 'es' ? 'Usa Chrome o Edge con Web Serial por HTTPS o localhost.' : 'Use a Web Serial browser over HTTPS or localhost.');
    const selectedPort = await navigator.serial.requestPort();
    await selectedPort.open({ baudRate: BAUD_RATE, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' });
    port = selectedPort;
    pendingBytes = new Uint8Array();
    if (firmware) elements['progress-label'].textContent = document.documentElement.lang === 'es' ? 'Listo para instalar.' : 'Ready to install.';
    elements['connection-status'].textContent = isES() ? 'Conectada · 115200 baudios' : 'Connected · 115200 baud'; log(document.documentElement.lang === 'es' ? 'Puerto conectado.' : 'Serial device connected.'); updateControls();
  } catch (error) { port = undefined; elements['connection-status'].textContent = (isES() ? 'Error de conexión. ' : 'Connection failed. ') + error.message; log(`Connection failed: ${error.message}`); updateControls(); }
  finally {
    connecting = false;
    updateControls();
  }
});
elements['disconnect-button'].addEventListener('click', disconnect);
elements['flash-button'].addEventListener('click', async () => {
  if (!port || !firmware || busy || loading) return;
  const selected = firmware, connected = port;
  if (!(await confirmFlash()) || selected !== firmware || connected !== port) return;
  try { await flash(); } catch (error) { elements['progress-label'].textContent = (isES() ? 'Error al instalar. ' : 'Flash failed. ') + error.message; log(`Flash failed: ${error.message}`); } });
elements['clear-log-button'].addEventListener('click', () => { elements['activity-log'].textContent = words[3]; });
navigator.serial?.addEventListener('disconnect', (event) => { if (event.target === port) disconnect(); });
updateControls();
