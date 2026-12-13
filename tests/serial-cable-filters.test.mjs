// SPDX-License-Identifier: MIT
// Copyright (c) 2026 lyra XE1POC
import assert from "node:assert/strict";
import test from "node:test";
import { CABLES, fromSerialInfo, usbSerialChip } from "../static/js/flasher/adapter.js";

test("Web Serial offers both AIOC CDC identities without treating them as USB-UART bridges", () => {
	for (const [usbVendorId, usbProductId] of [[0x1209, 0x7388], [0x0D8C, 0x000C]]) {
		const port = { usbVendorId, usbProductId };
		assert.ok(CABLES.some((filter) => filter.usbVendorId === usbVendorId && filter.usbProductId === usbProductId));
		assert.ok(!CABLES.some((filter) => filter.usbVendorId === usbVendorId && filter.usbProductId === undefined));
		assert.equal(fromSerialInfo(port).chip, "AIOC");
		assert.equal(usbSerialChip(port), false);
		assert.equal(fromSerialInfo({ usbVendorId, usbProductId: 0xFFFF }).chip, "other");
	}
	assert.ok(CABLES.some((filter) => filter.usbVendorId === 0x1A86 && filter.usbProductId === undefined));
	assert.equal(usbSerialChip({ usbVendorId: 0x1A86, usbProductId: 0x7523 }), true);
});

test("the RT Systems USB-K4Y is available without admitting every RT Systems product", () => {
	const port = { usbVendorId: 0x2100, usbProductId: 0x9E5D };
	assert.deepEqual(CABLES.filter((f) => f.usbVendorId === port.usbVendorId), [port]);
	assert.equal(fromSerialInfo(port).chip, "RT Systems USB-K4Y");
	assert.ok(usbSerialChip(port));
	assert.equal(usbSerialChip({ ...port, usbProductId: 0x9E5E }), false);
	assert.equal(fromSerialInfo({ usbVendorId: 0x2100 }).chip, "other");
});
