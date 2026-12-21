import assert from "node:assert/strict";
import { test } from "node:test";
import {
	BUILT_INS,
	covered,
	EXTRA_KINDS,
	identify,
	isBuiltin,
	shownLabel,
	toolIcon,
} from "../../../src/components/display/classify.ts";
import { ASK, CHECKLIST, GLOBE, PLUG, PUZZLE, ROBOT } from "../../support/theme.ts";

test("classify: the eight tools pi ships with are built in, and nothing else is", () => {
	assert.equal(BUILT_INS.length, 8);
	for (const name of BUILT_INS) assert.ok(isBuiltin(name), name);
	for (const other of ["Agent", "mcp__x__y", "Read", "read ", "tool_search", "codemode", ""])
		assert.equal(isBuiltin(other), false, other);
});

test("classify: one Nerd Font glyph per kind under nerd icons, nothing under ascii", () => {
	const kinds = [...BUILT_INS, ...EXTRA_KINDS];
	assert.deepEqual(
		kinds.map((k) => toolIcon(k, "nerd")),
		[
			"\u{F15C}",
			"\u{EA85}",
			"\u{F054}",
			"\u{F044}",
			"\u{F0C7}",
			"\u{F002}",
			"\u{F115}",
			"\u{F114}",
			// fa-globe · fa-plug · md-robot_outline · fa-question_circle_o · oct-checklist · fa-puzzle_piece, read off Nerd Fonts 3.5.1
			"\u{F0AC}",
			"\u{F1E6}",
			"\u{F167A}",
			"\u{F29C}",
			"\u{F45E}",
			"\u{F12E}",
		],
	);
	assert.deepEqual(
		[GLOBE, PLUG, ROBOT, ASK, CHECKLIST, PUZZLE],
		kinds.slice(8).map((k) => toolIcon(k, "nerd")),
	);
	assert.ok(kinds.every((k) => toolIcon(k, "ascii") === ""));
});

test("classify: all covers every tool, compact only pi's own, off none", () => {
	for (const name of [...BUILT_INS, "mcp__x__y", "Agent", "", "anything"])
		assert.equal(covered(name, "all"), true, `${name} under all`);
	for (const name of BUILT_INS) assert.equal(covered(name, "compact"), true, name);
	for (const other of ["mcp__x__y", "Agent", "web_search", ""])
		assert.equal(covered(other, "compact"), false, `${other} under compact`);
	assert.equal(covered("read", "off"), false);
});

test("identify: a built-in is its own kind, named as pi names it, with no scope", () => {
	assert.deepEqual(identify("powershell", undefined), { kind: "powershell", label: "powershell", scope: "" });
	assert.deepEqual(identify("read", { name: "read", namespace: { name: "mcp__read" } }), {
		kind: "read",
		label: "read",
		scope: "",
	});
});

test("identify: the registry names an MCP tool's server, and the tool keeps only its own name", () => {
	// pi-mcp-adapter flattens a server's tools to `<server>_<tool>`; pi's own MCP writes `mcp__<server>__<tool>`.
	assert.deepEqual(identify("zread_search_doc", { name: "zread_search_doc", namespace: { name: "mcp__zread" } }), {
		kind: "mcp",
		label: "search_doc",
		scope: "@zread",
	});
	assert.deepEqual(
		identify("mcp__github__search_issues", {
			name: "mcp__github__search_issues",
			namespace: { name: "mcp__github" },
		}),
		{
			kind: "mcp",
			label: "search_issues",
			scope: "@github",
		},
	);
	// An alias of the namespace counts as the server's name too.
	assert.deepEqual(
		identify("docs_search", { name: "docs_search", namespace: { name: "mcp__docs", aliases: ["docs"] } }),
		{
			kind: "mcp",
			label: "search",
			scope: "@docs",
		},
	);
	// A tool registered under a name that says nothing about its server keeps its whole name.
	assert.deepEqual(identify("lookup", { name: "lookup", namespace: { name: "mcp__slow" } }), {
		kind: "mcp",
		label: "lookup",
		scope: "@slow",
	});
});

test("identify: an MCP namespace proxy has no name of its own until the call says which tool it calls", () => {
	assert.deepEqual(
		identify("mcp__zai_mcp_server", { name: "mcp__zai_mcp_server", namespace: { name: "mcp__zai_mcp_server" } }),
		{
			kind: "mcp",
			label: "",
			scope: "@zai_mcp_server",
		},
	);
});

test("identify: with no registry to ask, a name written `mcp__<server>__<tool>` still says its server", () => {
	assert.deepEqual(identify("mcp__github__search_issues", undefined), {
		kind: "mcp",
		label: "search_issues",
		scope: "@github",
	});
	// A bare `mcp__<server>` is only a proxy once the registry says so; by itself it is just a name.
	assert.equal(identify("mcp__docs", undefined).kind, "tool");
});

test("identify: a tool pi does not ship with takes its kind from a word in its name, checked in a fixed order", () => {
	const kind = (name: string) => identify(name, undefined).kind;
	assert.deepEqual(["Agent", "SubagentWorkflow", "get_subagent_result"].map(kind), ["agent", "agent", "agent"]);
	assert.deepEqual(
		["ask_user_question", "goal_questionnaire"].map(kind),
		["ask", "ask"],
		"asking wins over the goal it belongs to",
	);
	assert.deepEqual(["todo", "set_goal_tasks", "propose_goal_draft", "update_goal_task"].map(kind), [
		"task",
		"task",
		"task",
		"task",
	]);
	assert.deepEqual(["web_search", "fetch_content", "web-reader_webReader", "read_url"].map(kind), [
		"web",
		"web",
		"web",
		"web",
	]);
	// Code search is not web search, so `search` alone decides nothing, and `tasks` is not `ask`: only whole words count.
	assert.deepEqual(["tool_search", "symbol_search", "codemode", "lens_diagnostics", "mask_data", ""].map(kind), [
		"tool",
		"tool",
		"tool",
		"tool",
		"tool",
		"tool",
	]);
	assert.deepEqual(identify("web_search", undefined), { kind: "web", label: "web_search", scope: "" });
});

test("identify: a name comes from its author, so control and format characters are stripped before a row shows it", () => {
	// The invisible characters go; the hyphen stays, so the name still reads as its two words.
	assert.deepEqual(identify("web\u202E-search\u200B", undefined), { kind: "web", label: "web-search", scope: "" });
});

test("shownLabel: a name of at most twenty cells is itself; a longer one is cut at the end with an ellipsis", () => {
	assert.equal(shownLabel("a".repeat(20)), "a".repeat(20));
	assert.equal(shownLabel("a".repeat(21)), `${"a".repeat(19)}…`);
	assert.equal(shownLabel(""), "");
});
