import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import type { AgentToolResult, ToolRenderers } from "@earendil-works/pi-coding-agent";
import { type Component, Text, type TuiMouseEvent, visibleWidth } from "@earendil-works/pi-tui";
import type { Identity } from "../../../src/components/display/classify.ts";
import {
	type RendererDeps,
	type RowHooks,
	type RowState,
	rowRenderers,
} from "../../../src/components/display/renderer.ts";
import { LOOK, renderCtx } from "../../support/display.ts";
import { ARROW, ARROW_L, FILE, PLUG, paint, plain, ROBOT, SAVE, T, TERM } from "../../support/theme.ts";

/** A pill's text as the terminal shows it: the left cap, the glyph, the name, the right cap. */
const pill = (icon: string, name: string): string => `${ARROW_L} ${icon} ${name} ${ARROW}`;
// Braille frames by code point, since they cannot be told apart by eye: SPIN at a mocked clock of 1000 ms, and 2500 ms later.
const FRAME = "\u2834";
const LATER = "\u2827";

type Deps = Partial<RendererDeps> & Pick<RendererDeps, "mine" | "running">;
/** Every hook a test needs; `registration` answers nothing unless a test says otherwise. */
const hooks = (o: Deps): RendererDeps => ({
	icons: () => "nerd",
	registration: () => undefined,
	rowRendered: () => {},
	...o,
});
const flush = (c: Component, width = 80): string[] => c.render(width).map((l) => plain(l).trimEnd());
/** A row's plain text at `width`: the left part, the room that is left over, the right cluster. */
const fitted = (left: string, right: string, width = 80): string =>
	`${left}${" ".repeat(width - visibleWidth(left) - visibleWidth(right))}${right}`;
const TEXT = (body: string): AgentToolResult<undefined> => ({
	content: [{ type: "text", text: body }],
	details: undefined,
});
const BAR = paint("borderMuted", "│");
const registered: RendererDeps["registration"] = (name) =>
	name === "zread_search_doc" ? { name, namespace: { name: "mcp__zread" } } : undefined;

test("rowRenderers: a row draws its own shell", () => {
	assert.equal(rowRenderers("read", undefined, hooks({ mine: () => true, running: () => true })).renderShell, "self");
});

test("renderer: a row streaming its arguments shows the clock's frame and the path so far; execution starts a clock of its own", (t: TestContext) => {
	t.mock.timers.enable({ apis: ["Date"], now: 1000 });
	const r = rowRenderers("read", undefined, hooks({ mine: () => true, running: () => true }));
	assert.deepEqual(flush(r.renderCall!({ path: "src/con" }, T, renderCtx({ args: { path: "src/con" } }))), [
		` ${FRAME} ${pill(FILE, "read")}   src/con`,
	]);
	const state = {} as RowState;
	const running = r.renderCall!(
		{ path: "src/config.ts" },
		T,
		renderCtx({ args: { path: "src/config.ts" }, executionStarted: true }, state),
	);
	t.mock.timers.tick(2500);
	assert.deepEqual(flush(running), [fitted(` ${LATER} ${pill(FILE, "read")}   src/config.ts`, "2.5s")]);
	// The running elapsed time is painted dim by the header layout; no other test pins that colour.
	assert.ok(running.render(80)[0]!.includes(paint("dim", "2.5s")));
});

test("renderer: the result slot hands the header its metrics and error note; collapsed, it renders nothing", (t: TestContext) => {
	t.mock.timers.enable({ apis: ["Date"], now: 1000 });
	const r = rowRenderers("bash", undefined, hooks({ mine: () => true, running: () => true }));
	const state = {} as RowState;
	const args = { command: "npm run build" };
	const header = r.renderCall!(args, T, renderCtx({ args, executionStarted: true }, state));
	const final = renderCtx({ args, executionStarted: true, isPartial: false, isError: true, durationMs: 3100 }, state);
	assert.deepEqual(
		flush(
			r.renderResult!(
				TEXT("npm ERR! Failed at the prism@0.6.0 build script.\n\nCommand exited with code 1"),
				{ expanded: false, isPartial: false },
				T,
				final,
			),
		),
		[],
	);
	const lines = header.render(80);
	const left = ` \u2717 ${pill(TERM, "bash")}   npm run build`;
	assert.equal(plain(lines[0]!), fitted(left, "exit 1 · 3.1s"));
	// The note starts under the command: the pad, the mark, a space, a ten-cell pill, three cells of room.
	assert.equal(plain(lines[1]!), `${" ".repeat(16)}npm ERR! Failed at the prism@0.6.0 build script.`);
	// The mark in the error colour, the pill painted whole by the theme, the command dim as it arrived.
	assert.ok(
		lines[0]!.includes(
			` ${paint("error", "\u2717")} ${LOOK.pill("bash", TERM, "bash")}   ${paint("dim", "npm run build")}`,
		),
	);
	assert.ok(lines[1]!.includes(paint("error", "npm ERR! Failed at the prism@0.6.0 build script.")));
	assert.ok(lines.every((l) => l.endsWith("\x1b[0m")));
});

test("renderer: a partial result leaves the row running; a write shows its line count from the arguments alone", (t: TestContext) => {
	t.mock.timers.enable({ apis: ["Date"], now: 1000 });
	const r = rowRenderers("write", undefined, hooks({ mine: () => true, running: () => true }));
	const args = { path: "docs/plan.md", content: "a\nb\nc" };
	const header = r.renderCall!(args, T, renderCtx({ args }));
	r.renderResult!(TEXT(""), { expanded: false, isPartial: true }, T, renderCtx({ args, isPartial: true }));
	assert.deepEqual(flush(header), [fitted(` ${FRAME} ${pill(SAVE, "write")}   docs/plan.md`, "3 lines")]);
});

test("renderer: arguments still streaming, or not an object at all, still render one line", (t: TestContext) => {
	t.mock.timers.enable({ apis: ["Date"], now: 1000 });
	const r = rowRenderers("bash", undefined, hooks({ mine: () => true, running: () => true }));
	for (const args of [undefined, "npm te", [], {}]) {
		const lines = r.renderCall!(args as never, T, renderCtx({ args })).render(80);
		assert.equal(lines.length, 1);
		assert.ok(plain(lines[0]!).startsWith(` ${FRAME} ${pill(TERM, "bash")}`), String(args));
	}
});

test("renderer: a tool the rows have no rules for is read from the registry once and drawn by the shape of its arguments", () => {
	let asked = 0;
	const deps = hooks({
		mine: () => true,
		running: () => true,
		registration: (name) => {
			asked++;
			return registered(name);
		},
	});
	const r = rowRenderers("zread_search_doc", undefined, deps);
	const state = {} as RowState;
	const args = { repo_name: "vitejs/vite", query: "plugin API" };
	const ctx = renderCtx({ args, executionStarted: true, isPartial: false }, state);
	const header = r.renderCall!(args, T, ctx);
	r.renderResult!(TEXT("x".repeat(920)), { expanded: false, isPartial: false }, T, { ...ctx, durationMs: 210 });
	r.renderCall!(args, T, ctx);
	assert.equal(asked, 1, "the identity is kept once the registry has named the tool");
	const zread: Identity = { kind: "mcp", label: "search_doc", scope: "@zread" };
	assert.deepEqual(state.identity, zread);
	const line = header.render(80)[0]!;
	// The server's own argument does not fit at 80 columns next to the size and the time, so the row counts it.
	assert.equal(
		plain(line),
		fitted(` \u2713 ${pill(PLUG, "search_doc")} @zread  "plugin API"  +1`, "920 chars · 210ms"),
	);
	assert.ok(line.includes(paint("muted", "@zread")) && line.includes(paint("dim", "+1")));
});

test("renderer: while the registry knows nothing the row goes by the name alone, and asks again on the next render", () => {
	const answers: (ReturnType<typeof registered> | undefined)[] = [undefined, { name: "Agent", namespace: undefined }];
	const r = rowRenderers(
		"Agent",
		undefined,
		hooks({ mine: () => true, running: () => true, registration: () => answers.shift() }),
	);
	const state = {} as RowState;
	const args = { subagent_type: "Explore", description: "find sites", prompt: "You are…" };
	r.renderCall!(args, T, renderCtx({ args }, state));
	assert.equal(state.identity, undefined, "a miss is not kept");
	r.renderCall!(args, T, renderCtx({ args }, state));
	assert.deepEqual(state.identity, { kind: "agent", label: "Agent", scope: "" }, "a hit is kept");
	// The pill names the agent that ran, and the description is all the subject holds. The frame is the real
	// clock's here, so the assertion starts past it.
	const line = flush(r.renderCall!(args, T, renderCtx({ args }, state)))[0]!;
	assert.ok(line.includes(`${pill(ROBOT, "Explore")}   "find sites"`), line);
	assert.ok(!line.includes("prompt") && !line.includes("subagent_type"), line);
});

test("renderer: a call pi cut short takes the interrupted mark from the result, with no note, keeping the time it took", (t: TestContext) => {
	t.mock.timers.enable({ apis: ["Date"], now: 1000 });
	const r = rowRenderers("bash", undefined, hooks({ mine: () => true, running: () => true }));
	const args = { command: "sleep 10" };
	const state = {} as RowState;
	const header = r.renderCall!(args, T, renderCtx({ args, executionStarted: true }, state));
	r.renderResult!(
		TEXT("Operation aborted"),
		{ expanded: false, isPartial: false },
		T,
		renderCtx({ args, isError: true, isPartial: false, durationMs: 4000 }, state),
	);
	const lines = flush(header);
	assert.deepEqual(lines, [fitted(` \u2298 ${pill(TERM, "bash")}   sleep 10`, "4.0s")]);
	assert.ok(header.render(80)[0]!.includes(paint("muted", "\u2298")));
});

test("renderer: when a run ends under a row that never got a result, the row hears it and freezes its clock", (t: TestContext) => {
	t.mock.timers.enable({ apis: ["Date"], now: 1000 });
	const seen: [string, RowHooks][] = [];
	let running = true;
	const r = rowRenderers(
		"read",
		undefined,
		hooks({ mine: () => true, running: () => running, rowRendered: (id, h) => void seen.push([id, h]) }),
	);
	const args = { path: "a.ts" };
	const state = {} as RowState;
	r.renderCall!(args, T, renderCtx({ args, executionStarted: true }, state));
	t.mock.timers.tick(3000);
	// The run ends three seconds in: the controller interrupts the row, which redraws itself.
	running = false;
	seen.at(-1)![1].interrupt();
	assert.deepEqual(flush(r.renderCall!(args, T, renderCtx({ args, executionStarted: true }, state))), [
		fitted(` \u2298 ${pill(FILE, "read")}   a.ts`, "3.0s"),
	]);
	t.mock.timers.tick(5000);
	assert.ok(
		flush(r.renderCall!(args, T, renderCtx({ args, executionStarted: true }, state)))[0]!.endsWith("3.0s"),
		"the clock does not run on",
	);
});

test("renderer: expanded, both slots show the tool's own rendering behind a rail", () => {
	let first: Component | undefined;
	const base: ToolRenderers = {
		renderCall: (_args, _theme, ctx) => {
			assert.equal(ctx.lastComponent, first, "the tool's renderer gets back the component it returned last time");
			const made: Component = { render: (w) => [`w=${w}`], invalidate() {} };
			first = made;
			return made;
		},
		renderResult: () => new Text("\nout", 0, 0),
	};
	const r = rowRenderers("read", base, hooks({ mine: () => true, running: () => true }));
	const state = {} as RowState;
	const call = r.renderCall!({}, T, renderCtx({ expanded: true }, state));
	assert.deepEqual(
		call.render(80).map((l) => plain(l).trimEnd()),
		[" \u2502 w=77"],
	);
	r.renderCall!({}, T, renderCtx({ expanded: true }, state));
	const result = r.renderResult!(
		TEXT("ignored"),
		{ expanded: true, isPartial: false },
		T,
		renderCtx({ expanded: true }, state),
	);
	assert.deepEqual(
		result.render(80).map((l) => plain(l).trimEnd()),
		[" \u2502", " \u2502 out"],
	);
	assert.ok(result.render(80).every((l) => l.startsWith(` ${BAR}`)));
});

test("renderer: expanded with no base renderer, a title with its arguments and the raw text stand in", () => {
	const r = rowRenderers("read", undefined, hooks({ mine: () => true, running: () => true }));
	const args = { path: "x.ts" };
	assert.deepEqual(
		r.renderCall!(args, T, renderCtx({ args, expanded: true }))
			.render(80)
			.map((l) => plain(l).trimEnd()),
		[" \u2502 read", " \u2502   path: x.ts"],
	);
	assert.deepEqual(
		r.renderResult!(TEXT("x\ny"), { expanded: true, isPartial: false }, T, renderCtx({ expanded: true }))
			.render(80)
			.map((l) => plain(l).trimEnd()),
		[" \u2502 x", " \u2502 y"],
	);
});

test("renderer: the rail hands mouse events to the tool's component, shifted past the rail", () => {
	const seen: number[] = [];
	const inner: Component = { render: () => ["x"], invalidate() {}, handleMouse: (e) => void seen.push(e.x) };
	const r = rowRenderers("read", { renderCall: () => inner }, hooks({ mine: () => true, running: () => true }));
	r.renderCall!({}, T, renderCtx({ expanded: true })).handleMouse?.({ x: 9, y: 0 } as TuiMouseEvent);
	assert.deepEqual(seen, [6]);
});

test("renderer: every collapsed render tells the controller how to redraw and to interrupt the row", () => {
	const seen: [string, RowHooks][] = [];
	const invalidate = () => {};
	const r = rowRenderers(
		"read",
		undefined,
		hooks({ mine: () => true, running: () => true, rowRendered: (id, h) => void seen.push([id, h]) }),
	);
	r.renderCall!({}, T, renderCtx({ toolCallId: "c9", invalidate }));
	assert.equal(seen.length, 1);
	assert.equal(seen[0]![0], "c9");
	assert.equal(seen[0]![1].invalidate, invalidate);
	assert.equal(typeof seen[0]![1].interrupt, "function");
});

test("renderer: a row that is no longer ours renders the tool's own view from the same pair", () => {
	let mine = true;
	const base: ToolRenderers = { renderCall: () => new Text("pi's own row", 0, 0) };
	const r = rowRenderers("read", base, hooks({ mine: () => mine, running: () => true }));
	const ctx = renderCtx({ args: { path: "a.ts" } });
	assert.ok(plain(r.renderCall!({ path: "a.ts" }, T, ctx).render(80)[0]!).includes(pill(FILE, "read")));
	mine = false;
	assert.deepEqual(flush(r.renderCall!({ path: "a.ts" }, T, ctx)), ["pi's own row"]);
});
