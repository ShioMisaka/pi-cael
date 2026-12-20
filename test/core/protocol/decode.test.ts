import assert from "node:assert/strict";
import { test } from "node:test";
import { serializeTable } from "../../../src/core/protocol/contract.ts";
import {
	decodeAction,
	decodeActionDone,
	decodeApplied,
	decodeApply,
	decodeOpen,
	decodeQuery,
	decodeRegister,
} from "../../../src/core/protocol/decode.ts";
import { SAMPLE } from "../../support/tables.ts";

const TABLE = serializeTable(SAMPLE);

// One well-formed message per channel; a register with `status: "error"` and no table must also decode.
const MESSAGES = {
	query: { protocol: 1, requestId: "q1", panelVersion: "0.1.0" },
	register: {
		protocol: 1,
		id: "status-bar",
		kind: "plugin",
		title: { en: "Status bar", zh: "状态栏" },
		version: "1.0.0",
		source: "npm",
		commands: [{ name: "cael:status-bar", description: "Toggle the bar" }],
		actions: [{ id: "flip", label: { en: "Flip", zh: "翻转" } }],
		table: TABLE,
		status: "ok",
		enabled: true,
		inUse: { "ctx.turns": 3 },
		loaded: { "ctx.turns": 2 },
	},
	erroredRegister: {
		protocol: 1,
		id: "broken",
		kind: "component",
		title: { en: "Broken" },
		version: "0.0.1",
		status: "error",
		error: { en: "boom", zh: "炸了" },
		enabled: false,
		inUse: {},
		loaded: {},
	},
	// An ok register must answer with its table; the same register errored may come without one.
	okRegisterWithoutTable: {
		protocol: 1,
		id: "no-table",
		kind: "component",
		title: { en: "No table" },
		version: "1.0.0",
		status: "ok",
		enabled: true,
		inUse: {},
		loaded: {},
	},
	apply: { requestId: "q1", target: "status-bar", reason: "edit" },
	applied: {
		id: "status-bar",
		requestId: "q1",
		changed: ["volume"],
		issues: [{ key: "volume", scope: "project", legacy: false, message: { en: "out of range", zh: "超出范围" } }],
	},
	action: { requestId: "q2", target: "status-bar", action: "flip", args: { side: "b" } },
	actionDone: { id: "status-bar", requestId: "q2", status: { zh: "已翻转" } },
	open: { target: "status-bar" },
};

const DECODERS: ((data: unknown) => unknown)[] = [
	decodeQuery,
	decodeRegister,
	decodeApply,
	decodeApplied,
	decodeAction,
	decodeActionDone,
	decodeOpen,
];

test("decode: every message type accepts a well-formed message", () => {
	assert.deepEqual(decodeQuery(MESSAGES.query), MESSAGES.query);
	assert.deepEqual(decodeRegister(MESSAGES.register), MESSAGES.register);
	assert.deepEqual(decodeRegister(MESSAGES.erroredRegister), MESSAGES.erroredRegister);
	assert.deepEqual(decodeApply(MESSAGES.apply), MESSAGES.apply);
	assert.deepEqual(decodeApplied(MESSAGES.applied), MESSAGES.applied);
	assert.deepEqual(decodeAction(MESSAGES.action), MESSAGES.action);
	assert.deepEqual(decodeActionDone(MESSAGES.actionDone), MESSAGES.actionDone);
	assert.deepEqual(decodeOpen(MESSAGES.open), MESSAGES.open);
});

test("decode: a missing or mistyped field makes the message null", () => {
	// One row per decoder, each row one broken field.
	assert.equal(decodeQuery({ protocol: 1 }), null);
	assert.equal(decodeQuery({ ...MESSAGES.query, panelVersion: 1 }), null);
	// A plugin's malformed table must decode to null, never throw: the panel lists the entry as errored.
	assert.equal(decodeRegister({ ...MESSAGES.register, table: { ...TABLE, settings: "no" } }), null);
	assert.equal(decodeRegister({ ...MESSAGES.register, title: {} }), null);
	assert.equal(decodeRegister({ ...MESSAGES.register, status: "pending" }), null);
	assert.equal(decodeApply({ ...MESSAGES.apply, reason: "purge" }), null);
	assert.equal(decodeApplied({ ...MESSAGES.applied, changed: ["volume", 2] }), null);
	// A Localized with neither language is null wherever one appears.
	assert.equal(
		decodeApplied({ ...MESSAGES.applied, issues: [{ key: "volume", scope: "user", legacy: false, message: {} }] }),
		null,
	);
	assert.equal(decodeAction({ ...MESSAGES.action, args: { deep: { x: 1 } } }), null);
	assert.equal(decodeActionDone({ ...MESSAGES.actionDone, status: {} }), null);
	assert.equal(decodeOpen({ requestId: "q2" }), null);
	// A constraint kind the engine does not implement would be honored as always violated, resetting both
	// leaves on every resolve; the table is refused, and the pair of keys must be exactly two.
	const badHolds = {
		...MESSAGES.register,
		table: { ...TABLE, constraints: [{ keys: ["a", "b"], holds: "x", message: { en: "m" } }] },
	};
	assert.equal(decodeRegister(badHolds), null);
	const threeKeys = {
		...MESSAGES.register,
		table: { ...TABLE, constraints: [{ keys: ["a", "b", "c"], holds: "at-most", message: { en: "m" } }] },
	};
	assert.equal(decodeRegister(threeKeys), null);
	// An ok register without a readable table answers nothing; the errored twin above still decodes.
	assert.equal(decodeRegister(MESSAGES.okRegisterWithoutTable), null);

	// Nothing throws on garbage: every decoder answers null for whatever is not its message.
	for (const garbage of [null, 42, "cael", [], {}]) {
		for (const decode of DECODERS) {
			assert.equal(decode(garbage), null);
		}
	}
});
