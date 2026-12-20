import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { notify, notifyIssues } from "../../../src/core/host/notifier.ts";
import type { Issue } from "../../../src/core/index.ts";

/**
 * Points PI_CODING_AGENT_DIR at a throwaway agent dir for the duration of one test, because notify
 * reads the panel language through the default paths — the real user settings file otherwise.
 */
function isolateAgentDir(t: TestContext): void {
	const previous = process.env.PI_CODING_AGENT_DIR;
	const dir = mkdtempSync(join(tmpdir(), "cael-notifier-"));
	process.env.PI_CODING_AGENT_DIR = dir;
	t.after(() => {
		if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = previous;
		rmSync(dir, { recursive: true, force: true });
	});
}

test("notify: prefixes cael: and speaks the panel language", (t) => {
	isolateAgentDir(t);
	const toasts: [string, string][] = [];
	const ctx = { ui: { notify: (text: string, level?: string) => toasts.push([text, level ?? "info"]) } };
	notify(ctx, "warning", { en: "Enhance is off", zh: "提示词增强已关闭" });
	assert.deepEqual(toasts, [["cael: Enhance is off", "warning"]]);
});

test("notifyIssues: one warning lists up to three issues and a +N count, and nothing is sent for no issues", (t) => {
	isolateAgentDir(t);
	const toasts: [string, string][] = [];
	const ctx = { ui: { notify: (text: string, level?: string) => toasts.push([text, level ?? "info"]) } };
	const issue = (message: string): Issue => ({ key: "", scope: "user", legacy: false, message: { en: message } });

	notifyIssues(ctx, { en: "enhance" }, ["one", "two", "three", "four"].map(issue));
	assert.deepEqual(toasts, [["cael: enhance: one · two · three · (+1 more)", "warning"]]);

	toasts.length = 0;
	notifyIssues(ctx, { en: "enhance" }, []);
	assert.deepEqual(toasts, []);
});
