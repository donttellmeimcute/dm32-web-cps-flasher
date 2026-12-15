// RT-950 Pro installer text. Leave model names and file extensions unchanged.
const controls = [
  "h1", ".lead", "header a", "#safety-title", ".warning li:nth-child(1)", ".warning li:nth-child(2)", ".warning li:nth-child(3)",
  "#image-title", "#experimental-button", ".file-picker span", "#device-title", "#connect-button", "#disconnect-button",
  "#flash-title", "#flash-button", "#log-title", "#clear-log-button"
];
const messages = {
  en: [...controls.map(key => document.querySelector(key).textContent), "No firmware selected.", "Waiting for a firmware file and radio.", "Not connected.", "Ready."],
  es: [
    "Instalar firmware", "Instala una imagen .btf desde Chrome o Edge mediante Web Serial.", "Respaldar o restaurar la NAND de 4 MiB",
    "Antes de instalar", "Usa un navegador compatible con Web Serial.", "Entra en el modo de programación de la radio y conecta su cable USB de programación.", "Mantén la alimentación y esta página abierta hasta que termine la instalación.",
    "1. Elegir firmware", "Cargar firmware digital experimental", "Seleccionar un archivo .btf", "2. Conectar la radio", "Conectar por puerto serie", "Desconectar",
    "3. Instalar firmware", "Instalar firmware", "Actividad", "Limpiar", "Sin firmware seleccionado.", "Esperando el firmware y la radio.", "Sin conexión.", "Listo."
  ],
  ru: [
    "Установка прошивки", "Запись образа .btf через Web Serial в браузере Chromium.", "Резервное копирование и восстановление NAND (4 МиБ)",
    "Перед установкой", "Используйте браузер с поддержкой Web Serial.", "Переведите рацию в режим программирования и подключите USB-кабель программирования.", "Не отключайте питание и не закрывайте страницу до конца установки.",
    "1. Выбор прошивки", "Загрузить экспериментальную цифровую прошивку", "Выбрать файл .btf", "2. Подключение рации", "Подключить через порт", "Отключить",
    "3. Установка прошивки", "Записать прошивку", "Журнал", "Очистить", "Прошивка не выбрана.", "Ожидание файла прошивки и рации.", "Нет подключения.", "Готово."
  ],
  ja: [
    "ファームウェア書き込み", "ChromiumブラウザーのWeb Serialで.btfイメージを書き込みます。", "4 MiB NANDをバックアップまたは復元",
    "書き込みの前に", "Web Serial対応ブラウザーを使用してください。", "無線機をプログラミングモードにして、専用USBケーブルを接続します。", "書き込み完了まで電源を切ったり、このページを閉じたりしないでください。",
    "1. ファームウェアを選択", "デジタル実験版を読み込む", ".btfファイルを選択", "2. 無線機を接続", "シリアル接続", "切断",
    "3. ファームウェアを書き込む", "書き込み開始", "ログ", "クリア", "未選択です。", "ファイルと無線機の接続を待っています。", "未接続", "準備完了"
  ],
  ko: [
    "펌웨어 설치", "Chromium 브라우저에서 Web Serial로 .btf 이미지를 설치합니다.", "4 MiB NAND 백업 또는 복원",
    "설치 전 확인", "Web Serial을 지원하는 브라우저를 사용하세요.", "무전기를 프로그래밍 모드로 전환한 뒤 USB 프로그래밍 케이블을 연결하세요.", "설치가 끝날 때까지 전원을 끄거나 이 페이지를 닫지 마세요.",
    "1. 펌웨어 선택", "실험용 디지털 펌웨어 불러오기", ".btf 펌웨어 파일 선택", "2. 무전기 연결", "직렬 장치 연결", "연결 해제",
    "3. 펌웨어 설치", "펌웨어 설치", "작업 로그", "지우기", "선택된 펌웨어가 없습니다.", "파일 및 무전기 연결 대기 중입니다.", "연결 안 됨", "준비 완료"
  ]
};
const notes = {
  en: document.getElementById("experimental-details").textContent,
  es: "Solo para el RT-950 Pro. Incluye NXDN48/96, P25T y DMR Tier III. Los canales nuevos solo reciben. Usa el Web CPS correspondiente para transmitir en potencia baja calibrada. Al activar el acceso troncal la radio inicia el registro en la red seleccionada. Usa únicamente sistemas de prueba autorizados. P25 Fase 2 solo recibe. Falta verificar el rendimiento de RF con una radio física.",
  ru: "Только для RT-950 Pro. Поддерживает NXDN48/96, P25T и DMR Tier III. Новые каналы работают только на прием. Для передачи с калиброванной малой мощностью используйте совместимый Web CPS. При включении транкинга начинается регистрация в выбранной сети. Используйте только разрешенные тестовые системы. P25 Phase 2 только на прием. Радиочасть требует проверки на оборудовании.",
  ja: "RT-950 Pro専用。NXDN48/96、P25T、DMR Tier IIIに対応します。新規チャンネルは受信専用です。校正済み低出力での送信には対応Web CPSを使用します。トランキングを有効にすると選択したネットワークへの登録が始まります。使用許可のある試験システムに限ります。P25 Phase 2は受信専用です。RF性能は実機での検証が必要です。",
  ko: "RT-950 Pro 전용입니다. NXDN48/96, P25T, DMR Tier III를 지원합니다. 새 채널은 수신 전용입니다. 보정된 저출력 송신에는 해당 Web CPS를 사용하세요. 트렁킹을 켜면 선택한 네트워크에 등록이 시작됩니다. 승인된 시험 시스템만 사용하세요. P25 Phase 2는 수신 전용입니다. RF 성능은 실제 장비로 검증해야 합니다."
};

export function render(code) {
  const words = messages[code];
  controls.forEach((key, i) => { document.querySelector(key).textContent = words[i]; });
  document.title = "RT-950 Pro · " + words[0];
  const details = document.getElementById("experimental-details");
  if (code !== "en") {
    const links = [...details.querySelectorAll("a")];
    details.replaceChildren(notes[code], " ", links[0], " · ", links[1]);
  } else {
    details.replaceChildren(...original.cloneNode(true).childNodes);
  }
  return words.slice(controls.length);
}
const original = document.getElementById("experimental-details").cloneNode(true);
