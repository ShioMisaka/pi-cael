import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import type { Identity } from "../../../src/components/display/classify.ts";
import { callSummary, type ResultLike } from "../../../src/components/display/describe.ts";
import { charMetrics, described, labelOf, subjectOf } from "../../../src/components/display/subject.ts";
import { LOOK } from "../../support/display.ts";
import { paint, plain } from "../../support/theme.ts";

const dim = (s: string): string => paint("dim", s);
const text = (body: string, details?: unknown): ResultLike => ({ content: [{ type: "text", text: body }], details });

test("subject: one string argument leads by its key's name, the rest follow as key=value in the order given", () => {
	assert.deepEqual(subjectOf({ search_query: "pi tool renderer", location: "cn" }, LOOK), {
		lead: dim('"pi tool renderer"'),
		trail: [dim('location="cn"')],
	});
	// A key that names the subject wins wherever it stands, over a list of records too; otherwise the first string argument leads.
	assert.equal(
		subjectOf({ repo_name: "vitejs/vite", query: "plugin API", language: "en" }, LOOK).lead,
		dim('"plugin API"'),
	);
	assert.deepEqual(subjectOf({ query: "x", options: [{ name: "a" }] }, LOOK), {
		lead: dim('"x"'),
		trail: [dim('options=[{"name":"a"}]')],
	});
	assert.deepEqual(subjectOf({ repo_name: "vitejs/vite", query: "plugin API", language: "en" }, LOOK).trail, [
		dim('repo_name="vitejs/vite"'),
		dim('language="en"'),
	]);
	assert.equal(subjectOf({ name: "build", other: "x" }, LOOK).lead, dim('"build"'));
});

test("subject: only a string leads; a number, a flag or nothing at all goes to the trail or nowhere", () => {
	assert.deepEqual(subjectOf({ id: 3, action: "update", status: "completed" }, LOOK), {
		lead: dim('"update"'),
		trail: [dim("id=3"), dim('status="completed"')],
	});
	assert.deepEqual(subjectOf({ limit: 5 }, LOOK), { lead: "", trail: [dim("limit=5")] });
	assert.deepEqual(subjectOf({ no_cache: false, return_format: "text" }, LOOK), { lead: dim('"text"'), trail: [] });
	// `false`, `null`, an empty string and an empty container all say nothing.
	assert.deepEqual(subjectOf({ a: "", b: null, c: false, d: [], e: {}, f: 0 }, LOOK), {
		lead: "",
		trail: [dim("f=0")],
	});
	for (const empty of [undefined, null, "text", 7, [], {}])
		assert.deepEqual(subjectOf(empty, LOOK), { lead: "", trail: [] }, String(empty));
});

test("subject: true is the bare key, a small container shows as JSON and a large one as a count", () => {
	assert.deepEqual(subjectOf({ tasks: [{ id: "task-1", title: "Write tests" }], block_completion: true }, LOOK), {
		lead: dim('"Write tests"'),
		trail: [dim("block_completion")],
	});
	// A list of records says what it is about in its first record, and then leaves the subject.
	assert.deepEqual(
		subjectOf({ questions: [{ question: "Which library?", options: ["a", "b"] }, { question: "Second?" }] }, LOOK),
		{
			lead: dim('"Which library?"'),
			trail: [],
		},
	);
	const many = Array.from({ length: 30 }, (_, i) => i);
	const s = subjectOf({ query: "q", paths: ["a", "b"], schema: { a: 1, b: 2, c: 3, d: 4 }, tags: many }, LOOK);
	assert.deepEqual(s.trail.map(plain), ['paths=["a","b"]', "schema{4}", "tags[30]"]);
});

test("subject: a value is flattened, stripped of terminal controls and cut, so no argument can break the row", () => {
	const s = subjectOf({ query: "a\nb\x1b[31m\tc", note: "y".repeat(60), name: 'say "hi"' }, LOOK);
	assert.equal(plain(s.lead), '"a b c"');
	assert.equal(visibleWidth(s.trail[0]!), 24);
	assert.ok(plain(s.trail[0]!).startsWith('note="yyy') && plain(s.trail[0]!).endsWith("…"));
	// A string shows as it was given, between quotes: escaping its own quotes would be noise, not information.
	assert.equal(plain(subjectOf({ name: 'say "hi"' }, LOOK).lead), '"say "hi""');
	assert.ok(
		s.lead.startsWith("\x1b[38;5;8m") && s.trail.every((item) => item.startsWith("\x1b[38;5;8m")),
		"all of it dim",
	);
});

test("charMetrics: the size of a result in characters, in the footer's buckets, and nothing for an empty one", () => {
	assert.deepEqual(charMetrics(text("hello"), LOOK), [dim("5 chars")]);
	assert.deepEqual(charMetrics(text("x".repeat(5800)), LOOK), [dim("5.8k chars")]);
	// Terminal sequences are not characters the user ever saw, and a wide one still counts once.
	assert.deepEqual(charMetrics(text("\x1b[31mabc\x1b[0m文档"), LOOK), [dim("5 chars")]);
	assert.deepEqual(charMetrics(text(""), LOOK), []);
	assert.deepEqual(charMetrics(undefined, LOOK), []);
	const imageOnly = { content: [{ type: "image", data: "…" }] };
	assert.deepEqual(charMetrics(imageOnly as ResultLike, LOOK), [dim("image")]);
	// pi's MCP renderer saves a long output to a file and names it in the details: the row shows a cut.
	assert.deepEqual(charMetrics(text("x", { fullOutputPath: "/tmp/out" }), LOOK), [
		dim("1 chars"),
		paint("warning", "⚠ truncated"),
	]);
});

test("labelOf: an MCP proxy's pill names the tool it calls and an agent row the agent that ran, once the arguments arrive", () => {
	const proxy: Identity = { kind: "mcp", label: "", scope: "@zai_mcp_server" };
	assert.equal(labelOf("mcp__zai_mcp_server", proxy, { tool: "web_search", args: { q: "x" } }), "web_search");
	// Before the call says which tool it calls, the pill shows the tool's own name.
	assert.equal(labelOf("mcp__zai_mcp_server", proxy, {}), "mcp__zai_mcp_server");
	assert.equal(labelOf("mcp__zai_mcp_server", proxy, { tool: 7 }), "mcp__zai_mcp_server");
	const agent: Identity = { kind: "agent", label: "Agent", scope: "" };
	assert.equal(labelOf("Agent", agent, { subagent_type: "Explore", description: "d" }), "Explore");
	assert.equal(labelOf("Agent", agent, { description: "d" }), "Agent");
	assert.equal(
		labelOf("search_doc", { kind: "mcp", label: "search_doc", scope: "@zread" }, { tool: "x" }),
		"search_doc",
	);
});

test("described: a built-in keeps pi's own summary; a proxy describes the call it makes; an agent row its description alone", () => {
	const read: Identity = { kind: "read", label: "read", scope: "" };
	const args = { path: "src/config.ts", offset: 10, limit: 40 };
	assert.deepEqual(described(read, args, true, LOOK), { lead: callSummary("read", args, LOOK), trail: [] });
	const proxy: Identity = { kind: "mcp", label: "", scope: "@zai_mcp_server" };
	assert.equal(
		plain(described(proxy, { tool: "web_search", args: { query: "pi renderer", limit: 5 } }, true, LOOK).lead),
		'"pi renderer"',
	);
	const agent: Identity = { kind: "agent", label: "Agent", scope: "" };
	assert.deepEqual(
		described(agent, { subagent_type: "Explore", description: "find sites", prompt: "You are…" }, true, LOOK),
		{
			lead: dim('"find sites"'),
			trail: [],
		},
	);
});

test("described: while the arguments stream an empty subject shows an ellipsis; a finished call with nothing to say shows nothing", () => {
	const tool: Identity = { kind: "tool", label: "ping", scope: "" };
	assert.equal(described(tool, {}, false, LOOK).lead, dim("..."));
	assert.equal(described(tool, {}, true, LOOK).lead, "");
});
