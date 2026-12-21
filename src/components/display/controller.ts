// The compact tool rows' runtime, rewritten as a FeatureRuntime: it owns the row bookkeeping and the
// animation tick, while the resolver registration itself lives in the feature's factory — pi resolves
// a resumed session's rows before session_start, so the resolver cannot wait for a runtime.

import type { ExtensionContext, ToolRenderers } from "@earendil-works/pi-coding-agent";
import { type FeatureHandle, type FeatureRuntime, fmtDuration, type Timers } from "../../core/index.ts";
import { covered, type ToolRegistration } from "./classify.ts";
import { type RowHooks, rowRenderers } from "./renderer.ts";
import type { DisplayConfig } from "./settings.ts";

export interface DisplayController extends FeatureRuntime<DisplayConfig> {
	/** The compact pair for a tool the mode covers, the tool's own answer otherwise — read at resolve time. */
	resolve(toolName: string, next: () => ToolRenderers | undefined): ToolRenderers | undefined;
	onToolStart(toolCallId: string, toolName: string): void;
	onToolEnd(toolCallId: string): void;
	/** An agent run began: from now on a row without a result is running, not cut short. */
	onAgentStart(): void;
	/** The run ended: every row still waiting for a result was cut short, so each hears it before the bookkeeping goes (agent_end). */
	onAgentEnd(): void;
	/** Shows `Thinking… Ns` in pi's working status; the seconds move with the deltas themselves. */
	onThinkingDelta(ctx: ExtensionContext): void;
	/** Hands pi's working status back the moment visible output streams. */
	onVisibleDelta(): void;
	/** Same restore for a message that ends without visible output (a bare thought, an Esc, an error). */
	onAssistantMessageEnd(): void;
}

export function createDisplay(deps: {
	timers: Timers;
	handle: FeatureHandle<DisplayConfig>;
	getCtx: () => ExtensionContext | undefined;
	/** What pi's registry knows about a tool by name; the renderer reads it, never the resolver. */
	registration: (toolName: string) => ToolRegistration | undefined;
}): DisplayController {
	const { timers, handle, getCtx, registration } = deps;
	const inFlight = new Set<string>();
	// Each row's hooks, keyed by its tool call id. pi renders a row before `tool_execution_start`
	// too (the call arrives while arguments still stream), so the renderer registers here whatever it drew.
	const rows = new Map<string, RowHooks>();
	let tick: ReturnType<Timers["setInterval"]> | undefined;
	// Whether an agent run is on, the line between a row that is still waiting and one that was cut short.
	let running = false;

	const config = () => handle.config();
	// The one switch the renderer and the resolver share, read on every use so an apply lands at once.
	const mine = (toolName: string): boolean => config().enabled && covered(toolName, config().tools);

	// The tick runs only in a tui session with at least the built-in rows on: a second Cael instance inside a
	// subagent's print-mode session must neither tick nor touch anything the user sees.
	const live = (): boolean => getCtx()?.mode === "tui" && config().enabled && config().tools !== "off";

	const stopTick = (): void => {
		if (tick !== undefined) timers.clearInterval(tick);
		tick = undefined;
	};

	const clearTools = (): void => {
		inFlight.clear();
		rows.clear();
		stopTick();
	};

	/** Hands every tracked row back to its tool: one invalidate each, so the next render runs through the same pair and comes back as the tool's own. */
	const handBack = (): void => {
		const hooks = [...rows.values()];
		clearTools();
		for (const { invalidate } of hooks) invalidate();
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
			for (const id of inFlight) rows.get(id)?.invalidate();
		}, 200);
	};

	return {
		// A fresh session must not inherit stale rows, a running flag or a thinking status — the controller lives
		// across sessions, so `start` runs the old session_start reset.
		start: () => {
			running = false;
			clearTools();
			endThinking();
		},
		resolve: (toolName, next) =>
			mine(toolName)
				? rowRenderers(toolName, next(), {
						icons: () => config().icons,
						mine: () => mine(toolName),
						running: () => running,
						registration,
						rowRendered: (toolCallId, hooks) => {
							rows.set(toolCallId, hooks);
						},
					})
				: next(),
		onToolStart: (toolCallId, toolName) => {
			if (!live() || !mine(toolName)) return;
			inFlight.add(toolCallId);
			startTick();
		},
		onToolEnd: (toolCallId) => {
			inFlight.delete(toolCallId);
			rows.delete(toolCallId);
			// Nothing animates between tools: a tick left running would spin an idle row's clock.
			if (inFlight.size === 0) stopTick();
		},
		onAgentStart: () => {
			running = true;
		},
		onAgentEnd: () => {
			// A row still tracked here never got its result: each stops its clock where the run ended. pi records
			// `Operation aborted` for such a call when it can, and the result slot reads that; this is for the
			// ways a run can end without one.
			running = false;
			for (const { interrupt } of rows.values()) interrupt();
			clearTools();
			endThinking();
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
		update: () => {
			// The old `syncConfig`, plus the hand-back: once the mode no longer covers every tool, rows drawn
			// compact go back to their tool on their next render; the built-ins come straight back.
			if (!(config().enabled && config().tools === "all") && rows.size > 0) handBack();
			// An apply that turns the thinking status off must not leave our message sitting in pi's frame.
			if (!config().thinking) endThinking();
		},
		stop: () => {
			endThinking();
			handBack();
		},
		shutdown: () => {
			// A new session's rows die with the old transcript; no invalidate may reach a dead component.
			running = false;
			clearTools();
			endThinking();
		},
	};
}
