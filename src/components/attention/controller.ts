// The attention runtime, rewritten as a FeatureRuntime: the old controller minus its command handling
// and settings persistence — the panel commands now, and the store writes now.

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { AgentTracker, FeatureRuntime, Timers } from "../../core/index.ts";
import {
	baseTitle,
	beginRun,
	initialState,
	type Mark,
	noteAssistantStopReason,
	type SoundKind,
	settle,
	titleFor,
} from "./decision.ts";
import { msgAttention } from "./messages.ts";
import type { AttentionConfig } from "./settings.ts";

/** Injectable I/O boundary for attention: audio playback. Persistence lives in the core's store now. */
export interface AttentionIO {
	play(kind: SoundKind, volume: number): void;
}

export interface AttentionController extends FeatureRuntime<AttentionConfig> {
	/** Plays the question tone for a `rpiv:ask-user:prompt` event, when alerts are on. */
	question(): void;
	onAgentStart(): void;
	onAssistantMessageEnd(stopReason: string | undefined): void;
	onAgentSettled(aborted: boolean, ctx: ExtensionContext): void;
	onSessionInfoChanged(ctx: ExtensionContext): void;
}

export function createAttention(deps: {
	io: AttentionIO;
	timers: Timers;
	agents: AgentTracker;
	getConfig: () => AttentionConfig;
}): AttentionController {
	const { io, timers, agents, getConfig } = deps;
	let state = initialState();
	// The context the host last handed a hook: the runtime is only ever created by a ctx-carrying
	// `apply`, and every ctx-bearing hook refreshes it, so `question()` — which the event bus calls
	// with no context of its own — still sees the live session.
	let current: ExtensionContext | undefined;
	// The handle type rides on Timers itself: the facade does not re-export TimerHandle.
	let titleTimer: ReturnType<Timers["setTimeout"]> | undefined;

	const stopTitleTimer = (): void => {
		if (titleTimer !== undefined) timers.clearTimeout(titleTimer);
		titleTimer = undefined;
	};

	const isTui = (): boolean => current?.mode === "tui";

	/** Updates the tracked dot and terminal title; cancels any deferred rename re-apply timer. */
	const showMark = (mark: Mark | null): void => {
		stopTitleTimer();
		state.mark = mark;
		if (!isTui() || current === undefined) return;
		current.ui.setTitle(titleFor(mark, baseTitle(current.sessionManager.getSessionName(), current.cwd)));
	};

	/** Plays `kind` when in TUI mode and attention audio is enabled with non-zero volume. */
	const playAlert = (kind: SoundKind): void => {
		const cfg = getConfig();
		if (!isTui() || !cfg.enabled || !cfg.sound || cfg.volume <= 0) return;
		io.play(kind, cfg.volume);
	};

	/** The old `reset`: clears the dot, cancels the rename timer and drops the run state and the tracker. */
	const reset = (): void => {
		if (state.mark !== null) showMark(null);
		else stopTitleTimer();
		state = initialState();
		agents.clear();
	};

	return {
		start: (ctx) => {
			current = ctx;
		},
		update: (ctx) => {
			// The old `syncConfig`: an apply that turns attention or the title off must not leave our dot sitting.
			current = ctx;
			const cfg = getConfig();
			if ((!cfg.enabled || !cfg.title) && state.mark !== null) showMark(null);
		},
		stop: (ctx) => {
			current = ctx;
			reset();
		},
		shutdown: reset,
		action: (ctx, action) => {
			current = ctx;
			if (action.startsWith("preview-")) {
				const kind = action.slice("preview-".length);
				// A preview plays at the configured volume whatever `sound` says; volume 0 stays silent.
				const cfg = getConfig();
				if (kind === "done" || kind === "error" || kind === "question") {
					if (cfg.volume > 0) io.play(kind, cfg.volume);
					return msgAttention.previewed(kind);
				}
				return;
			}
			if (action === "clear-dots") {
				showMark(null);
				agents.clear();
				return msgAttention.cleared();
			}
			// An unknown action declines to speak: the host answers without a status.
		},
		question: () => playAlert("question"),
		onAgentStart: () => {
			if (beginRun(state)) showMark(null);
		},
		onAssistantMessageEnd: (stopReason) => {
			noteAssistantStopReason(state, "assistant", stopReason);
		},
		onAgentSettled: (aborted, ctx) => {
			current = ctx;
			const cfg = getConfig();
			if (!cfg.enabled || !isTui()) return;
			const action = settle(state, aborted, agents.busy());
			if (action.type !== "alert") return;
			playAlert(action.mark);
			if (cfg.title) showMark(action.mark);
		},
		onSessionInfoChanged: (ctx) => {
			current = ctx;
			const cfg = getConfig();
			const mark = state.mark;
			if (mark === null || !cfg.enabled || !cfg.title || !isTui()) return;
			stopTitleTimer();
			// pi rewrites the window title on session rename; re-apply the active dot on the next tick.
			titleTimer = timers.setTimeout(() => {
				titleTimer = undefined;
				const latest = getConfig();
				if (state.mark === mark && latest.enabled && latest.title) showMark(mark);
			}, 0);
		},
	};
}
