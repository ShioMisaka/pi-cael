// The compact tool rows' runtime, rewritten as a FeatureRuntime: it owns the row bookkeeping and the
// animation tick, while the resolver registration itself lives in the feature's factory — pi resolves
// a resumed session's rows before session_start, so the resolver cannot wait for a runtime.

import type { ExtensionContext, ToolRenderers } from "@earendil-works/pi-coding-agent";
import { type FeatureHandle, type FeatureRuntime, fmtDuration, type Timers } from "../../core/index.ts";
import { isBuiltin } from "./classify.ts";
import { builtinRenderers } from "./renderer.ts";
import type { DisplayConfig } from "./settings.ts";

export interface DisplayController extends FeatureRuntime<DisplayConfig> {
	/** The compact pair for a built-in while compact is on, pi's own answer otherwise — read at resolve time. */
	resolve(toolName: string, next: () => ToolRenderers | undefined): ToolRenderers | undefined;
	onToolStart(toolCallId: string, toolName: string): void;
	onToolEnd(toolCallId: string): void;
	/** Shows `Thinking… Ns` in pi's working status; the seconds move with the deltas themselves. */
	onThinkingDelta(ctx: ExtensionContext): void;
	/** Hands pi's working status back the moment visible output streams. */
	onVisibleDelta(): void;
	/** Same restore for a message that ends without visible output (a bare thought, an Esc, an error). */
	onAssistantMessageEnd(): void;
	/** Drops every tracked row and the thinking status with the run (agent_end), so no timer idles on. */
	onAgentEnd(): void;
}

export function createDisplay(deps: {
	timers: Timers;
	handle: FeatureHandle<DisplayConfig>;
	getCtx: () => ExtensionContext | undefined;
}): DisplayController {
	const { timers, handle, getCtx } = deps;
	const inFlight = new Set<string>();
	// Each row's `invalidate`, keyed by its tool call id. pi renders a row before `tool_execution_start`
	// too (the call arrives while arguments still stream), so the renderer registers here whatever is in flight.
	const rows = new Map<string, () => void>();
	let tick: ReturnType<Timers["setInterval"]> | undefined;

	const config = () => handle.config();
	// The one switch the renderer and the resolver share, read on every use so an apply lands at once.
	const compact = (): boolean => config().enabled && config().tools === "compact";

	// The tick runs only in a tui session with the compact rows on: a second Cael instance inside a
	// subagent's print-mode session must neither tick nor touch anything the user sees.
	const live = (): boolean => getCtx()?.mode === "tui" && compact();

	const stopTick = (): void => {
		if (tick !== undefined) timers.clearInterval(tick);
		tick = undefined;
	};

	const clearTools = (): void => {
		inFlight.clear();
		rows.clear();
		stopTick();
	};

	/** Hands every tracked row back to pi: one invalidate each, so the next render runs through the same pair and comes back as pi's own row. */
	const handBack = (): void => {
		const redraws = [...rows.values()];
		clearTools();
		for (const redraw of redraws) redraw();
	};

	// The clock behind `Thinking… Ns`, started by the first thinking delta and cleared by the first thing that ends
	// the thinking; `messageSet` remembers the status line is ours, so we only ever take it back once.
	let thinkingSince: number | undefined;
	let messageSet = false;

	// No argument means pi shows its own `Working` again; without the guard a plain message end would clear a
	// status pi itself has already replaced.
	const endThinking = (): void => {
		thinkingSince = undefined;
		if (!messageSet) return;
		messageSet = false;
		getCtx()?.ui.setWorkingMessage();
	};

	// pi redraws its own running bash line with a 200 ms timer and offers no `requestRender` on `ctx.ui`, so the
	// row's render-context `invalidate` is the only way to move the spinner and the elapsed time while it runs.
	const startTick = (): void => {
		if (tick !== undefined || !live()) return;
		tick = timers.setInterval(() => {
			for (const id of inFlight) rows.get(id)?.();
		}, 200);
	};

	return {
		// A fresh session must not inherit stale rows or a thinking status — the controller lives across
		// sessions, so `start` runs the old session_start reset.
		start: () => {
			clearTools();
			endThinking();
		},
		resolve: (toolName, next) =>
			isBuiltin(toolName) && compact()
				? builtinRenderers(toolName, next(), {
						icons: () => config().icons,
						compact,
						rowRendered: (toolCallId, invalidate) => {
							rows.set(toolCallId, invalidate);
						},
					})
				: next(),
		onToolStart: (toolCallId, toolName) => {
			if (!live() || !isBuiltin(toolName)) return;
			inFlight.add(toolCallId);
			startTick();
		},
		onToolEnd: (toolCallId) => {
			inFlight.delete(toolCallId);
			rows.delete(toolCallId);
			// Nothing animates between tools: a tick left running would spin an idle row's clock.
			if (inFlight.size === 0) stopTick();
		},
		onThinkingDelta: (ctx) => {
			// A second Cael instance inside a subagent's print-mode session must never touch what the user sees.
			if (ctx.mode !== "tui" || !config().thinking) return;
			// No timer drives the seconds: each delta re-reads the clock, so a slow stream simply moves slower.
			thinkingSince ??= Date.now();
			ctx.ui.setWorkingMessage(`Thinking… ${fmtDuration(Date.now() - thinkingSince)}`);
			messageSet = true;
		},
		onVisibleDelta: endThinking,
		onAssistantMessageEnd: endThinking,
		onAgentEnd: () => {
			clearTools();
			endThinking();
		},
		update: () => {
			// The old `syncConfig`, plus the hand-back: rows drawn compact go back to pi on their next render.
			if (!compact() && rows.size > 0) handBack();
			// An apply that turns the thinking status off must not leave our message sitting in pi's frame.
			if (!config().thinking) endThinking();
		},
		stop: () => {
			endThinking();
			handBack();
		},
		shutdown: () => {
			// A new session's rows die with the old transcript; no invalidate may reach a dead component.
			clearTools();
			endThinking();
		},
	};
}
