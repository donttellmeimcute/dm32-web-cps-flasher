// SPDX-License-Identifier: MIT
import { test } from "node:test";
import assert from "node:assert/strict";
import { keyringPart } from "../static/js/editor/modesview.js";
import { DMR_PRIV } from "../static/js/codeplug/records.js";
import { decode, empty, encode, newChannel } from "../static/js/codeplug/model.js";

function keyringEditor(model) {
	const inputs = new Map();
	const h = (tag, props, ...children) => {
		const events = {};
		const node = { ...props, children, addEventListener: (type, fn) => { events[type] = fn; }, events };
		if (props.id) inputs.set(props.id, node);
		return node;
	};
	const rows = keyringPart({ model, h, t: (k) => k, button: () => null, change: (_, update) => update() }, ["DMR"]);
	return { inputs, firstError: rows[2].children.at(-1) };
}

test("keys reject invalid hex and overlong input and accept grouped hex", () => {
	const m = empty();
	const original = "AB".repeat(5);
	m.keyring = [{ alg: 0x21, id: 7, key: original, flags: 0 }];
	const { inputs, firstError } = keyringEditor(m);
	const key = inputs.get("kr-key-0");
	let blocked = false;
	key.events.beforeinput({ data: "G", preventDefault: () => { blocked = true; } });
	assert.equal(blocked, true);
	for (const bad of ["ZZ" + original, original + "12"]) {
		key.value = bad;
		key.events.change();
		assert.equal(key.value, original);
		assert.equal(m.keyring[0].key, original);
		assert.equal(firstError.textContent, "editor.keys.bad");
	}
	key.value = "aa:bb:cc:dd:ee";
	key.events.change();
	assert.equal(m.keyring[0].key, "AABBCCDDEE");
	assert.equal(firstError.textContent, "");
});

test("DMR key ID edits move the matching channel through a codeplug round trip", () => {
	for (const [alg, privacy, size] of [[0x21, DMR_PRIV.enhanced, 5], [0x24, DMR_PRIV.aes128, 16], [0x25, DMR_PRIV.aes, 32]]) {
		const m = empty();
		const key = "AB".repeat(size);
		m.keyring = [{ alg, id: 7, key, flags: 0 }, { alg, id: 8, key, flags: 0 }];
		const channel = { mode: "dmr", rxHz: 438500000, txHz: 430900000, dmrPrivacyKey: 7 };
		m.channels.push(newChannel({ ...channel, name: "Encrypted", dmrPrivacy: privacy }),
			newChannel({ ...channel, name: "Basic", dmrPrivacy: DMR_PRIV.basic }));
		const { inputs, firstError } = keyringEditor(m);
		const id = inputs.get("kr-id-0");
		for (const bad of ["8", "2e1", "0", "256"]) {
			id.value = bad;
			id.events.change();
			assert.equal(id.value, "7");
			assert.equal(m.keyring[0].id, 7);
			assert.ok(firstError.textContent);
		}
		id.value = "29";
		id.events.change();
		const read = decode(encode(m));
		assert.equal(read.keyring[0].id, 29);
		assert.equal(read.channels[0].dmrPrivacyKey, 29);
		assert.equal(read.channels[1].dmrPrivacyKey, 7);
	}
});

test("all DMR ciphers enforce key size before input and on paste fallback", () => {
	for (const [alg, size] of [[0x21, 5], [0x24, 16], [0x25, 32]]) {
		const m = empty();
		const original = "AB".repeat(size);
		m.keyring = [{ alg, id: 7, key: original, flags: 0 }];
		const { inputs, firstError } = keyringEditor(m);
		const key = inputs.get("kr-key-0");
		let blocked = false;
		key.selectionStart = key.selectionEnd = original.length;
		key.events.beforeinput({ data: "C", preventDefault: () => { blocked = true; } });
		assert.equal(blocked, true);
		assert.equal(key.value, original);
		key.selectionStart = 0;
		key.selectionEnd = original.length;
		blocked = false;
		const grouped = Array(size).fill("cd").join(":");
		key.events.beforeinput({ data: grouped, preventDefault: () => { blocked = true; } });
		assert.equal(blocked, false);
		key.value = grouped;
		key.events.input({});
		key.value += "EF";
		key.events.input({});
		assert.equal(key.value, grouped);
		assert.ok(firstError.textContent);
		assert.equal(m.keyring[0].key, original);
		key.events.change();
		assert.equal(m.keyring[0].key, "CD".repeat(size));
	}
});
