// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Lyra XE1POC
import { messages } from "./text.js";
import { readManifest, checkPackage, checkImages } from "./validate.js";

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const lang = Object.hasOwn(messages, params.get("lang")) ? params.get("lang") : "es";
const words = messages[lang];
document.documentElement.lang = lang;
$("lang").value = lang;
$("lang").onchange = () => { location.search = "?lang=" + $("lang").value; };
$("back").href = lang === "es" ? "../" : "../../" + lang + "/flash/";
for (const el of document.querySelectorAll("[data-t]")) el.textContent = words[el.dataset.t];

function status(id, key, error = false) {
	$(id).classList.toggle("error", error);
	$(id).textContent = words[key];
}

async function get(path) {
	const r = await fetch(path, { cache: "no-cache" });
	if (!r.ok) throw Error(String(r.status));
	return new Uint8Array(await r.arrayBuffer());
}

async function download(kind, release) {
	const { name } = release[kind];
	$("sd").disabled = $("source").disabled = true;
	status("progress", "busy");
	try {
		const bytes = await get("../../firmware/ic705/" + name);
		await checkPackage(bytes, kind, release);
		const a = document.createElement("a");
		const url = URL.createObjectURL(new Blob([bytes], { type: kind === "sd" ? "application/zip" : "application/x-xz" }));
		a.download = name;
		a.href = url;
		document.body.append(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 60000);
		status("progress", "ok");
	} catch {
		status("progress", "fail", true);
	} finally {
		$("sd").disabled = $("source").disabled = false;
	}
}

async function checkCopy(selected, release) {
	$("verify").disabled = true;
	status("result", "busy");
	try {
		const files = new Map();
		if (selected.length !== Object.keys(release.files).length) throw Error("count");
		for (const file of selected) {
			const name = "IC-705/" + file.name.toUpperCase();
			if (files.has(name) || file.size !== release.files[name]?.bytes) throw Error("file");
			files.set(name, new Uint8Array(await file.arrayBuffer()));
		}
		await checkImages(files, release);
		status("result", "verified");
	} catch {
		status("result", "mismatch", true);
	} finally {
		$("picker").value = "";
		$("verify").disabled = false;
	}
}

async function init() {
	const release = await readManifest(await get("./release.json"));
	const repo = "https://github.com/donttellmeimcute/DM32-nxdn-p25";
	$("commit").href = repo + "/commit/" + release.revision;
	$("commit").textContent = release.revision.slice(0, 10);
	$("readme").href = repo + "/tree/" + release.revision + "/ports/ic705/native";
	$("readme").textContent = words.manual;
	$("digest").textContent = release.sd.sha256;
	for (const name of Object.keys(release.files)) {
		const li = document.createElement("li");
		li.textContent = name;
		$("files").append(li);
	}
	for (const kind of ["sd", "source"]) {
		$(kind).onclick = () => download(kind, release);
		$(kind).disabled = false;
	}
	$("verify").onclick = () => { $("result").textContent = ""; $("picker").click(); };
	$("picker").onchange = () => checkCopy(Array.from($("picker").files), release);
	$("verify").disabled = false;
}
init().catch(() => status("progress", "fail", true));
