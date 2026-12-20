import assert from "node:assert/strict";
import { test } from "node:test";
import { runFeature } from "../../../src/core/feature/host.ts";
import type { FeatureHandle, FeatureSpec } from "../../../src/core/feature/types.ts";
import {
	type AppliedMessage,
	bool,
	CHANNELS,
	defineTable,
	localized as L,
	type RegisterMessage,
	type SettingsOf,
} from "../../../src/core/index.ts";
import { createRig } from "../../support/host.ts";

type EchoConfig = SettingsOf<typeof ECHO>;

const ECHO = defineTable({
	id: "echo",
	title: L("Echo", "回声"),
	summary: L("A feature for tests.", "测试用的功能。"),
	settings: [
		bool({
			key: "enabled",
			default: true,
			requiresReload: true,
			label: L("Enabled", "开关"),
			description: L("On or off.", "开或关。"),
		}),
		bool({ key: "loud", default: false, label: L("Loud", "大声"), description: L("Ring loudly.", "大声响。") }),
	],
});

const calls: string[] = [];

const echoSpec = (): FeatureSpec<EchoConfig> => ({
	descriptor: {
		id: "echo",
		kind: "component",
		title: L("Echo", "回声"),
		version: "0.1.0",
		actions: [{ id: "ping", label: L("Ping", "乒乓") }],
	},
	table: ECHO,
	entryPoints: {
		when: "enabled",
		register: (pi) =>
			pi.registerCommand("echo", {
				description: "echo",
				handler: async () => {
					calls.push("command");
				},
			}),
	},
	create: (_handle) => ({
		start: () => {
			calls.push("start");
		},
		update: (_ctx, changed) => {
			calls.push(`update:${changed.join(",")}`);
		},
		stop: () => {
			calls.push("stop");
		},
		shutdown: () => {
			calls.push("shutdown");
		},
		action: (_ctx, action) => ({ en: `${action} done`, zh: `${action} 完成` }),
	}),
});

test("host: a feature enabled at session_start starts; a disabled one never starts but still answers cael:query", async (t) => {
	const rig = createRig(t);
	rig.writeUser({ cael: { echo: { loud: true } } });
	runFeature(rig.pi, echoSpec());
	await rig.fire("session_start");
	assert.deepEqual(calls, ["start"]);
	assert.equal(rig.commands.has("echo"), true);
	const stopped = createRig(t);
	runFeature(stopped.pi, echoSpec());
	stopped.writeUser({ cael: { echo: { enabled: false } } }); // disabled through the file: the default is on
	await stopped.fire("session_start");
	assert.equal(stopped.commands.has("echo"), false);
	assert.deepEqual(stopped.sent().filter((m) => m.channel === CHANNELS.query).length, 0);
	stopped.bus.emit(CHANNELS.query, { protocol: 1, requestId: "r1", panelVersion: "0.1.0" });
	const answer = stopped.sent().find((m) => m.channel === CHANNELS.register)!.data as RegisterMessage;
	assert.equal(answer.id, "echo");
	assert.equal(answer.enabled, false);
	// `loaded` is the effective value of every requiresReload leaf at session_start. A feature that started
	// disabled registered nothing, so nothing is pending while it stays off; the panel compares `loaded` with the effective value.
	assert.deepEqual(answer.loaded, { enabled: false });
});

test("host: cael:apply re-reads the files, passes the changed leaf keys to update, and acks with the requestId", async (t) => {
	calls.length = 0;
	const rig = createRig(t);
	rig.writeUser({ cael: { echo: { loud: true } } });
	runFeature(rig.pi, echoSpec());
	await rig.fire("session_start");
	rig.writeUser({ cael: { echo: { loud: false } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "rq1", reason: "file-sync" });
	assert.deepEqual(calls, ["start", "update:loud"]);
	const ack = rig.sent().find((m) => m.channel === CHANNELS.applied)!.data as AppliedMessage;
	assert.deepEqual(ack, { id: "echo", requestId: "rq1", changed: ["loud"], issues: [] });
	// A re-read with nothing changed still acks, reporting no changed leaves.
	rig.bus.emit(CHANNELS.apply, { requestId: "rq2", reason: "file-sync" });
	const acks = rig.sent().filter((m) => m.channel === CHANNELS.applied);
	assert.deepEqual(acks.at(-1)!.data, { id: "echo", requestId: "rq2", changed: [], issues: [] });
});

test("host: turning the feature off through the file stops it on the next apply; turning it on starts it", async (t) => {
	calls.length = 0;
	const rig = createRig(t);
	rig.writeUser({ cael: { echo: { loud: true } } });
	runFeature(rig.pi, echoSpec());
	await rig.fire("session_start");
	rig.writeUser({ cael: { echo: { enabled: false, loud: true } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "roff", reason: "toggle" });
	assert.deepEqual(calls, ["start", "stop"]);
	// `enabled` is an ordinary key for apply: only the next session_start withdraws the entry point.
	assert.equal(rig.commands.has("echo"), true);
	rig.writeUser({ cael: { echo: { enabled: true, loud: true } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "ron", reason: "toggle" });
	assert.deepEqual(calls, ["start", "stop", "start"]);
});

test("host: entry points registered always appear even while the feature is disabled", async (t) => {
	calls.length = 0;
	const rig = createRig(t);
	rig.writeUser({ cael: { echo: { enabled: false } } });
	const spec = echoSpec();
	runFeature(rig.pi, { ...spec, entryPoints: { when: "always", register: spec.entryPoints!.register } });
	await rig.fire("session_start");
	assert.equal(rig.commands.has("echo"), true);
	assert.deepEqual(calls, []);
});

test("host: validation issues are one notification at session_start and travel back in the ack instead", async (t) => {
	calls.length = 0;
	const rig = createRig(t);
	rig.writeUser({ cael: { echo: { loud: "yes" } } });
	runFeature(rig.pi, echoSpec());
	await rig.fire("session_start");
	assert.equal(rig.toasts.length, 1);
	assert.match(rig.toasts[0]![0], /^cael: Echo: /);
	assert.equal(rig.toasts[0]![1], "warning");
	rig.bus.emit(CHANNELS.apply, { requestId: "ri", reason: "file-sync" });
	// The apply's issues are never toasted; the panel shows them inline (B17).
	assert.equal(rig.toasts.length, 1);
	const ack = rig.sent().find((m) => m.channel === CHANNELS.applied)!.data as AppliedMessage;
	assert.ok(ack.issues.length >= 1);
	assert.equal(ack.issues[0]!.key, "loud");
});

test("host: cael:action reaches the runtime of the targeted feature only and answers on cael:action-done", async (t) => {
	calls.length = 0;
	const rig = createRig(t);
	runFeature(rig.pi, echoSpec());
	await rig.fire("session_start");
	rig.bus.emit(CHANNELS.action, { requestId: "ra1", target: "echo", action: "ping" });
	assert.deepEqual(
		rig.sent().filter((m) => m.channel === CHANNELS.actionDone),
		[
			{
				channel: CHANNELS.actionDone,
				data: { id: "echo", requestId: "ra1", status: { en: "ping done", zh: "ping 完成" } },
			},
		],
	);
	// Another feature's action is not ours to answer.
	rig.bus.emit(CHANNELS.action, { requestId: "ra2", target: "panel", action: "ping" });
	assert.equal(rig.sent().filter((m) => m.channel === CHANNELS.actionDone).length, 1);
});

test("host: session_shutdown calls shutdown, drops the runtime and leaves a later cael:action unanswered", async (t) => {
	calls.length = 0;
	const rig = createRig(t);
	runFeature(rig.pi, echoSpec());
	await rig.fire("session_start");
	await rig.fire("session_shutdown");
	assert.deepEqual(calls, ["start", "shutdown"]);
	rig.bus.emit(CHANNELS.action, { requestId: "ra", target: "echo", action: "ping" });
	assert.equal(rig.sent().filter((m) => m.channel === CHANNELS.actionDone).length, 0);
	// The host's bus subscriptions are dropped with the runtime, so even a query goes unanswered.
	rig.bus.emit(CHANNELS.query, { protocol: 1, requestId: "rq", panelVersion: "0.1.0" });
	assert.equal(rig.sent().filter((m) => m.channel === CHANNELS.register).length, 0);
});

test("host: config() before the first apply resolves from pi.getSettings(), and from the defaults while that still throws", async (t) => {
	calls.length = 0;
	const rig = createRig(t);
	rig.settings = { cael: { echo: { loud: true } } };
	let captured: FeatureHandle<EchoConfig> | undefined;
	const spec = echoSpec();
	runFeature(rig.pi, {
		...spec,
		factory: (_pi, made) => {
			captured = made;
		},
	});
	assert.deepEqual(captured!.config(), { enabled: true, loud: true });
	// While the entry is still loading, pi.getSettings() throws: the defaults are the answer, never the throw.
	rig.settings = () => {
		throw new Error("still loading");
	};
	assert.deepEqual(captured!.config(), { enabled: true, loud: false });
});

test("host: the project file is read only while ctx.isProjectTrusted() is true", async (t) => {
	calls.length = 0;
	const untrusted = createRig(t, { trusted: false });
	untrusted.writeProject({ cael: { echo: { loud: true } } });
	const spec = echoSpec();
	let captured: FeatureHandle<EchoConfig> | undefined;
	runFeature(untrusted.pi, {
		...spec,
		factory: (_pi, made) => {
			captured = made;
		},
	});
	await untrusted.fire("session_start");
	assert.deepEqual(captured!.config(), { enabled: true, loud: false });
	const trusted = createRig(t, { trusted: true });
	trusted.writeProject({ cael: { echo: { loud: true } } });
	runFeature(trusted.pi, {
		...spec,
		factory: (_pi, made) => {
			captured = made;
		},
	});
	await trusted.fire("session_start");
	assert.deepEqual(captured!.config(), { enabled: true, loud: true });
});

test("host: a cael:apply aimed at another id is ignored", async (t) => {
	calls.length = 0;
	const rig = createRig(t);
	runFeature(rig.pi, echoSpec());
	await rig.fire("session_start");
	rig.writeUser({ cael: { echo: { loud: true } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "rx", target: "panel", reason: "edit" });
	assert.deepEqual(calls, ["start"]);
	assert.equal(rig.sent().filter((m) => m.channel === CHANNELS.applied).length, 0);
});

test("host: config() inside update returns the applied values, not the previous snapshot", async (t) => {
	calls.length = 0;
	const rig = createRig(t);
	let loudInsideUpdate: boolean | undefined;
	const spec = echoSpec();
	runFeature(rig.pi, {
		...spec,
		create: (handle) => ({
			start: () => {
				calls.push("start");
			},
			update: () => {
				loudInsideUpdate = handle.config().loud;
			},
		}),
	});
	await rig.fire("session_start");
	rig.writeUser({ cael: { echo: { loud: true } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "rc", reason: "file-sync" });
	assert.equal(loudInsideUpdate, true);
});

test("host: a runtime hook that throws parks the feature off with one notice, and a later apply does not reach the dead runtime", async (t) => {
	calls.length = 0;
	const rig = createRig(t);
	const spec = echoSpec();
	runFeature(rig.pi, {
		...spec,
		create: () => ({
			start: () => {
				throw new Error("wire came loose");
			},
			update: () => {
				calls.push("update");
			},
		}),
	});
	await rig.fire("session_start");
	assert.deepEqual(rig.toasts, [
		["cael: Echo failed to start (wire came loose). Open /cael to turn it off.", "error"],
	]);
	assert.equal(rig.commands.has("echo"), false);
	rig.writeUser({ cael: { echo: { loud: true } } });
	rig.bus.emit(CHANNELS.apply, { requestId: "rp", reason: "file-sync" });
	assert.deepEqual(calls, []);
	rig.bus.emit(CHANNELS.action, { requestId: "ra", target: "echo", action: "ping" });
	assert.equal(rig.sent().filter((m) => m.channel === CHANNELS.actionDone).length, 0);
});
