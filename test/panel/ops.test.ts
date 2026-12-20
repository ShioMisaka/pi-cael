import assert from "node:assert/strict";
import { test } from "node:test";
import {
	classify,
	type ExecResult,
	OP_TIMEOUT_MS,
	opCommand,
	piBinary,
	shortSource,
	shown,
	switchSource,
} from "../../src/panel/index.ts";

const BINARY = { command: "/usr/bin/node", args: ["/x/pi"] };
const finished = (stdout: string, code: number, killed = false): ExecResult => ({ stdout, stderr: "", code, killed });

test("ops: piBinary prefers the running pi and falls back to pi on PATH", () => {
	assert.deepEqual(piBinary(["node", "/x/pi"]), { command: process.execPath, args: ["/x/pi"] });
	assert.deepEqual(piBinary(["node"]), { command: "pi", args: [] });
	assert.equal(OP_TIMEOUT_MS, 240_000);
});

test("ops: every command is shown before it runs, and update is never the bare update", () => {
	assert.equal(shown(opCommand(BINARY, "update", "git:github.com/x/y")), "pi update git:github.com/x/y");
	for (const op of ["install", "update", "remove"] as const) {
		assert.notDeepEqual(opCommand(BINARY, op, "git:github.com/x/y").args, ["update"]);
	}
	assert.deepEqual(switchSource(BINARY, "git:github.com/x/old", "git:github.com/x/new").map(shown), [
		"pi remove git:github.com/x/old",
		"pi install git:github.com/x/new",
	]);
	assert.equal(shortSource("git:github.com/ShioMisaka/pi-cael-status-bar"), "pi-cael-status-bar");
});

test("ops: a failed install reports the child's output and the manual command", () => {
	const failed = classify("install", finished("Installing /x...\nError: Path does not exist: /x", 1), false);
	assert.deepEqual(failed, { outcome: "failed", detail: "Error: Path does not exist: /x" });
});

test("ops: a hanging command is cancelled at the timeout", () => {
	assert.deepEqual(classify("update", finished("", 1, true), true), { outcome: "cancelled" });
	assert.deepEqual(classify("update", finished("", 1, true), false), { outcome: "failed", detail: "timed out" });
});

test("ops: an up-to-date update says so", () => {
	assert.deepEqual(classify("update", finished("/x is already up to date", 0), false), { outcome: "up-to-date" });
	assert.deepEqual(classify("update", finished("Updated /x", 0), false), { outcome: "updated" });
	assert.deepEqual(classify("remove", finished("Removed /x", 0), false), { outcome: "removed" });
});
