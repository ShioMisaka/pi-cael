import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { readScopeFiles, settingsPaths } from "../../../src/core/index.ts";

test("settingsPaths: the user file is <agent dir>/settings.json and the project file is <cwd>/.pi/settings.json", (t) => {
	// Restore rather than delete: a variable the runner already had must still be there for any later test.
	const previous = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = "/tmp/cael-test-agent";
	t.after(() => {
		if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = previous;
	});
	// The cwd is resolved before it is joined, as pi does; on Windows a resolve adds the drive's root.
	assert.deepEqual(settingsPaths("/work/proj"), {
		user: join("/tmp/cael-test-agent", "settings.json"),
		project: join(resolve("/work/proj"), ".pi", "settings.json"),
	});
});

test("readScopeFiles: never opens the project file of an untrusted project", () => {
	const opened: string[] = [];
	const io = {
		readFile: (path: string) => {
			opened.push(path);
			return "{}";
		},
	};
	readScopeFiles({ user: "/u/settings.json", project: "/p/.pi/settings.json" }, { trusted: false, io });
	assert.deepEqual(opened, ["/u/settings.json"]);
	readScopeFiles({ user: "/u/settings.json", project: "/p/.pi/settings.json" }, { trusted: true, io });
	assert.equal(opened.length, 3);
});

test("readScopeFiles: reads both files when trusted and reports a missing or an unparsable one", () => {
	const onDisk: Record<string, string> = { "/u/settings.json": '{"cael":{}}', "/p/.pi/settings.json": "{oops" };
	const io = {
		readFile: (path: string): string => {
			const text = onDisk[path];
			// The fake stands in for the real readFileSync, whose ENOENT is what a "missing" file is made of.
			if (text === undefined) throw Object.assign(new Error(`ENOENT: no such file: ${path}`), { code: "ENOENT" });
			return text;
		},
	};
	const paths = { user: "/u/settings.json", project: "/p/.pi/settings.json" };

	const unparsable = readScopeFiles(paths, { trusted: true, io });
	if (unparsable.user.status !== "ok") assert.fail("expected an ok user file");
	assert.deepEqual(unparsable.user.root, { cael: {} });
	const project = unparsable.project;
	if (project.status !== "invalid") assert.fail("expected an invalid project file");
	assert.equal(project.reason, "syntax");

	delete onDisk["/p/.pi/settings.json"];
	const missing = readScopeFiles(paths, { trusted: true, io });
	if (missing.user.status !== "ok") assert.fail("expected an ok user file");
	assert.deepEqual(missing.project, { status: "missing" });
});
