import { text } from "./text.js";
import { selector } from "../radtel.js";
// SPDX-License-Identifier: MIT
import { prepareImage, program, blockCount } from "./protocol.js";
const button = document.querySelector("button");
const status = document.querySelector("output");
const meter = document.querySelector("progress");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let words;
const choice = selector("rt1000", () => { meter.value = 0; }, code => {
	words = text[code];
	const paragraphs = document.querySelectorAll("main > p");
	paragraphs[0].textContent = words[0];
	paragraphs[1].textContent = words[1];
	button.textContent = words[2];
	const download = document.getElementById("download");
	download.href = "../../firmware/rt1000/rt1000-" + code + ".bin";
	download.textContent = words[3];
	download.nextElementSibling.textContent = words[4];
	meter.setAttribute("aria-label", words[6]);
	status.textContent = navigator.serial ? "" : words[8];
});
button.disabled = !navigator.serial;
button.onclick = async () => {
	button.disabled = choice.input.disabled = true;
	meter.value = 0;
	let port, reader, writer, opened = false;
	try {
		port = await navigator.serial.requestPort();
		const bytes = new Uint8Array(await choice.load());
		const image = prepareImage(bytes);
		await port.open({baudRate:115200, dataBits:8, stopBits:1, parity:"none", flowControl:"none"});
		opened = true;
		reader = port.readable.getReader();
		writer = port.writable.getWriter();
		status.textContent = words[5];
		async function ack(ms) {
			let timer;
			try {
				const {value, done} = await Promise.race([reader.read(), new Promise((_, reject) => {
					timer = setTimeout(() => reject(Error("Bootloader response timed out")), ms);
				})]);
				if (done || value?.length !== 1 || value[0] !== 6) throw Error("Unexpected bootloader response");
			} finally { clearTimeout(timer); }
		}
		await program(image, packet => writer.write(packet), ack, sleep, n => {
			meter.value = n;
			status.textContent = `${words[6]} ${n} / ${blockCount}`;
		});
		status.textContent = words[7];
	} catch (err) { status.textContent = err.message; }
	finally {
		if (reader) { try { await reader.cancel(); } catch {} reader.releaseLock(); }
		if (writer) writer.releaseLock();
		if (opened) { try { await port.close(); } catch {} }
		choice.input.disabled = false;
		button.disabled = !navigator.serial;
	}
};
