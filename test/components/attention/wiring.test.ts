import assert from "node:assert/strict";
import { test } from "node:test";
import {
	ATTENTION_TABLE,
	attentionFeature,
	msgAttention,
	type SoundKind,
} from "../../../src/components/attention/index.ts";
import { CHANNELS, guardedEntry, PROTOCOL_VERSION, type RegisterMessage, runFeature } from "../../../src/core/index.ts";
import { CAEL_VERSION, MIN_PI_VERSION } from "../../../src/version.ts";
import { createRig, type Rig } from "../../support/host.ts";

/** One sound the fake io was asked to play. */
type Sound = { kind: SoundKind; volume: number };

/** An attention io that records every play instead of touching the audio stack. */
const io = (sounds: Sound[]): { play(kind: SoundKind, volume: number): void } => ({
	play: (kind, volume) => {
		sounds.push({ kind, volume });
	},
});

const settle = (rig: Rig): Promise<void> => rig.fire("agent_settled", { aborted: false });

/** The one register answer the rig has seen, read back off the sent log. */
const registerAnswer = (rig: Rig): RegisterMessage => {
	const answer = rig
		.sent()
		.filter((m) => m.channel === CHANNELS.register)
		.at(-1)?.data as RegisterMessage;
	assert.ok(answer, "no register answer was sent");
	return answer;
};

/** The action-done answers on the sent log. */
const actionDone = (rig: Rig): { id: string; requestId: string; status?: unknown }[] =>
	rig
		.sent()
		.filter((m) => m.channel === CHANNELS.actionDone)
		.map((m) => m.data as { id: string; requestId: string; status?: unknown });

test("wiring: a settled run plays done and sets the title dot; volume 0 in the file silences the next settle without a reload", async (t) => {
	const rig = createRig(t);
	const sounds: Sound[] = [];
	runFeature(rig.pi, attentionFeature({ io: io(sounds) }));
	await rig.fire("session_start");
	await rig.fire("agent_start");
	await settle(rig);
	assert.deepEqual(sounds, [{ kind: "done", volume: 100 }]);
	assert.match(rig.titles.at(-1)!, /^🟢 /);
	rig.writeUser({ cael: { attention: { volume: 0 } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "attention", reason: "edit" });
	await rig.fire("agent_start");
	await settle(rig);
	assert.equal(sounds.length, 1);
	void t;
});

test("wiring: turning attention off through an apply clears the dot at once and silences the next settle", async (t) => {
	const rig = createRig(t);
	const sounds: Sound[] = [];
	runFeature(rig.pi, attentionFeature({ io: io(sounds) }));
	await rig.fire("session_start");
	await rig.fire("agent_start");
	await settle(rig);
	assert.match(rig.titles.at(-1)!, /^🟢 /);
	rig.writeUser({ cael: { attention: { enabled: false } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "attention", reason: "toggle" });
	assert.doesNotMatch(rig.titles.at(-1)!, /🟢|🔴/);
	await rig.fire("agent_start");
	await settle(rig);
	assert.equal(sounds.length, 1);
});

test("wiring: a background subagent or workflow still running suppresses the alert; clear-dots resets the tracker", async (t) => {
	const rig = createRig(t);
	const sounds: Sound[] = [];
	runFeature(rig.pi, attentionFeature({ io: io(sounds) }));
	await rig.fire("session_start");
	await rig.fire("agent_start");
	rig.bus.emit("subagents:workflow_started", { id: "w1" });
	await settle(rig);
	assert.equal(sounds.length, 0, "a workflow still running suppresses the alert");
	// The panel's clear action resets the tracker, so the next settle alerts again.
	rig.bus.emit(CHANNELS.action, { requestId: "r2", target: "attention", action: "clear-dots" });
	assert.deepEqual(actionDone(rig).at(-1)?.status, msgAttention.cleared());
	await rig.fire("agent_start");
	await settle(rig);
	assert.deepEqual(sounds, [{ kind: "done", volume: 100 }]);
});

test("wiring: the question sound follows rpiv:ask-user:prompt", async (t) => {
	const rig = createRig(t);
	const sounds: Sound[] = [];
	runFeature(rig.pi, attentionFeature({ io: io(sounds) }));
	await rig.fire("session_start");
	rig.bus.emit("rpiv:ask-user:prompt", { toolCallId: "q1", questions: [] });
	assert.deepEqual(sounds, [{ kind: "question", volume: 100 }]);
	// The questionnaire never touches the title.
	assert.deepEqual(rig.titles, []);
});

test("wiring: preview plays the asked sound at the configured volume and answers on cael:action-done", async (t) => {
	const rig = createRig(t);
	const sounds: Sound[] = [];
	runFeature(rig.pi, attentionFeature({ io: io(sounds) }));
	await rig.fire("session_start");
	rig.bus.emit(CHANNELS.action, { requestId: "r1", target: "attention", action: "preview-error" });
	assert.deepEqual(sounds, [{ kind: "error", volume: 100 }]);
	assert.deepEqual(actionDone(rig).at(-1), {
		id: "attention",
		requestId: "r1",
		status: msgAttention.previewed("error"),
	});
	// An unknown action answers without a status instead of guessing one.
	rig.bus.emit(CHANNELS.action, { requestId: "r2", target: "attention", action: "no-such-action" });
	const unknown = actionDone(rig).at(-1)!;
	assert.equal(unknown.id, "attention");
	assert.equal(unknown.requestId, "r2");
	assert.equal(unknown.status, undefined);
	// Another feature's action is not ours to answer at all.
	rig.bus.emit(CHANNELS.action, { requestId: "r3", target: "display", action: "preview-error" });
	assert.equal(actionDone(rig).filter((a) => a.requestId === "r3").length, 0);
	// Volume 0 plays nothing, whatever `sound` says.
	rig.writeUser({ cael: { attention: { volume: 0 } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r4", target: "attention", reason: "edit" });
	rig.bus.emit(CHANNELS.action, { requestId: "r5", target: "attention", action: "preview-done" });
	assert.equal(sounds.length, 1);
});

test("wiring: legacy piPrism.attention keys drive the feature", async (t) => {
	const rig = createRig(t);
	const sounds: Sound[] = [];
	rig.writeUser({ piPrism: { attention: { volume: 40 } } });
	runFeature(rig.pi, attentionFeature({ io: io(sounds) }));
	await rig.fire("session_start");
	await rig.fire("agent_start");
	await settle(rig);
	assert.deepEqual(sounds, [{ kind: "done", volume: 40 }]);
	// A cael key in the same file wins over the legacy one it replaces.
	rig.writeUser({ cael: { attention: { volume: 70 } }, piPrism: { attention: { volume: 40 } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "r1", target: "attention", reason: "edit" });
	await rig.fire("agent_start");
	await settle(rig);
	assert.deepEqual(sounds.at(-1), { kind: "done", volume: 70 });
});

test("wiring: non-tui modes never touch the title or play", async (t) => {
	const rig = createRig(t, { mode: "rpc" });
	const sounds: Sound[] = [];
	runFeature(rig.pi, attentionFeature({ io: io(sounds) }));
	await rig.fire("session_start");
	await rig.fire("agent_start");
	await settle(rig);
	assert.deepEqual(sounds, []);
	assert.deepEqual(rig.titles, []);
	rig.bus.emit("rpiv:ask-user:prompt", { toolCallId: "q1" });
	assert.equal(sounds.length, 0);
});

test("wiring: a session rename re-applies the active dot on the next tick and leaves the plain title alone", async (t) => {
	const rig = createRig(t);
	const sounds: Sound[] = [];
	runFeature(rig.pi, attentionFeature({ io: io(sounds), timers: rig.timers }));
	await rig.fire("session_start");
	await rig.fire("agent_start");
	await settle(rig);
	assert.match(rig.titles.at(-1)!, /^🟢 /);
	rig.ctx.sessionName = "renamed";
	await rig.fire("session_info_changed", { name: "renamed" });
	rig.timers.tick(1);
	assert.ok(rig.titles.at(-1)!.startsWith("🟢 π - renamed - "));
	// With no dot active the rename schedules nothing and rewrites nothing.
	await rig.fire("agent_start");
	rig.ctx.sessionName = "renamed-again";
	await rig.fire("session_info_changed", { name: "renamed-again" });
	assert.equal(rig.timers.pending(), 0);
	assert.doesNotMatch(rig.titles.at(-1)!, /🟢|🔴/);
});

test("wiring: an entry that fails to start is listed with its table and can be turned off", async (t) => {
	const rig = createRig(t);
	await guardedEntry({
		id: "attention",
		kind: "component",
		title: ATTENTION_TABLE.title,
		version: CAEL_VERSION,
		minPi: MIN_PI_VERSION,
		table: ATTENTION_TABLE,
		start: async () => {
			throw new Error("boom");
		},
	})(rig.pi);
	await rig.fire("session_start");
	assert.deepEqual(rig.toasts, [
		["cael: Attention alerts failed to start (boom). Open /cael to turn it off.", "error"],
	]);
	rig.bus.emit(CHANNELS.query, { protocol: PROTOCOL_VERSION, requestId: "q", panelVersion: "0.1.0" });
	const answer = registerAnswer(rig);
	assert.equal(answer.status, "error");
	assert.equal(answer.id, "attention");
	assert.equal(answer.table!.id, "attention");
	// The switch still answers: with the entry off a fresh query reports enabled false, so the panel lists it.
	rig.writeUser({ cael: { attention: { enabled: false } } });
	await rig.fire("session_start");
	rig.bus.emit(CHANNELS.query, { protocol: PROTOCOL_VERSION, requestId: "q2", panelVersion: "0.1.0" });
	assert.equal(registerAnswer(rig).enabled, false);
});
