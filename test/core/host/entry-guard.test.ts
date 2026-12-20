import assert from "node:assert/strict";
import { test } from "node:test";
import { VERSION } from "@earendil-works/pi-coding-agent";
import { type EntrySpec, guardedEntry, supportsPi } from "../../../src/core/host/entry-guard.ts";
import { CHANNELS, decodeRegister, localized as L, msgHost } from "../../../src/core/index.ts";
import { createRig, type Rig } from "../../support/host.ts";
import { SAMPLE } from "../../support/tables.ts";

const spec = (start: EntrySpec["start"]): EntrySpec => ({
	id: "boom",
	kind: "component",
	title: L("Boom", "爆炸"),
	version: "0.1.0",
	minPi: "1.10.0",
	table: SAMPLE,
	start,
});
const query = (rig: Rig) => rig.bus.emit(CHANNELS.query, { protocol: 1, requestId: "r", panelVersion: "0.1.0" });
const register = (rig: Rig) => decodeRegister(rig.sent().find((m) => m.channel === CHANNELS.register)!.data)!;

test("guard: on a supported pi it calls start and the feature's own answers take over", async (t) => {
	const rig = createRig(t);
	let started = false;
	await guardedEntry(
		spec(() => {
			started = true;
		}),
	)(rig.pi);
	assert.equal(started, true);
	await rig.fire("session_start");
	query(rig);
	// nothing failed: nothing to answer for
	assert.equal(rig.sent().filter((m) => m.channel === CHANNELS.register).length, 0);
});

test("guard: a start that throws becomes one notice naming the feature, and the entry still answers with its table so it can be turned off", async (t) => {
	const rig = createRig(t);
	await guardedEntry(
		spec(() => {
			throw new Error("wire came loose");
		}),
	)(rig.pi);
	await rig.fire("session_start");
	assert.deepEqual(rig.toasts, [
		["cael: Boom failed to start (wire came loose). Open /cael to turn it off.", "error"],
	]);
	query(rig);
	const answer = register(rig);
	assert.equal(answer.status, "error");
	assert.equal(answer.table!.id, "sample");
	assert.equal(answer.enabled, true);
});

test("guard: an older pi gets no registration but a notice at session_start and an error answer", async (t) => {
	const rig = createRig(t);
	let started = false;
	await guardedEntry({
		...spec(() => {
			started = true;
		}),
		minPi: "99.0.0",
	})(rig.pi);
	assert.equal(started, false);
	await rig.fire("session_start");
	// The one thing the old-pi path does: the notice, with nothing proactively put on the bus.
	assert.deepEqual(rig.toasts, [[`cael: ${msgHost.needsPi("99.0.0", VERSION).en}`, "warning"]]);
	assert.equal(rig.sent().filter((m) => m.channel === CHANNELS.register).length, 0);
	assert.equal(rig.commands.size, 0);
	query(rig);
	const answer = register(rig);
	assert.equal(answer.status, "error");
	assert.deepEqual(answer.error, msgHost.needsPi("99.0.0", VERSION));
	assert.equal(answer.table!.id, "sample");
	assert.equal(answer.enabled, true);
});

test("supportsPi: compares numerically per component, not lexically", () => {
	assert.equal(supportsPi("1.10.0", "1.10.0"), true);
	assert.equal(supportsPi("1.9.9", "1.10.0"), false);
	assert.equal(supportsPi("1.10.1", "1.10.0"), true);
});
