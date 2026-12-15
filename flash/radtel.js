// SPDX-License-Identifier: MIT
import { languages, initialLanguage } from "../static/js/flasher/languages.js";

const labels = {
  es: "Idioma del firmware", en: "Firmware language", ru: "Язык прошивки",
  ja: "ファームウェアの言語", ko: "펌웨어 언어",
};

export function selector(board, onChange, render) {
  const input = document.getElementById("firmware-language");
  const language = initialLanguage(new URLSearchParams(location.search).get("lang"));
  for (const [code, name] of Object.entries(languages)) {
    const option = new Option(name, code, false, code === language);
    option.lang = code;
    input.add(option);
  }
  function update() {
    const code = input.value;
    document.documentElement.lang = code;
    document.getElementById("language-label").textContent = labels[code];
    const url = new URL(location.href);
    url.searchParams.set("lang", code);
    history.replaceState(null, "", url);
    render(code);
  }
  input.onchange = () => { update(); onChange(); };
  update();
  const file = () => board + "-" + input.value + (board === "rt1000" ? ".bin" : ".btf");
  const base = "../../firmware/" + board + "/";
  async function load() {
    const code = input.value;
    const name = file();
    const response = await fetch(base + "languages.json", {cache: "no-store"});
    if (!response.ok) throw Error("Release manifest unavailable");
    const info = (await response.json())[code];
    if (!info || info.language !== code || info.board !== board + "pro" || info.file !== name)
      throw Error("Unexpected model or firmware language");
    const image = await fetch(base + name, {cache: "no-cache"});
    if (!image.ok) throw Error("Firmware unavailable");
    const data = await image.arrayBuffer();
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    const hash = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
    if (input.value !== code || info.size !== data.byteLength || info.sha256 !== hash)
      throw Error("Firmware verification failed");
    return data;
  }
  return { input, load, file };
}
