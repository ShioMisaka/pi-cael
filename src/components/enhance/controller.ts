// The enhancement runtime, rewritten as a FeatureRuntime: the old controller minus its command handling —
// the panel replaces /prism enhance, and /enhance is the flow's only command alongside Alt+E.

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	cleanName,
	type FeatureRuntime,
	frameColor,
	lowestThinkingLevel,
	notify,
	statusRule,
	type Timers,
} from "../../core/index.ts";
import { recentTurns, turnChars } from "./context.ts";
import { type EnhanceFrame, enhanceEditor, newEnhanceFrame } from "./editor.ts";
import {
	begin,
	type EnhanceReply,
	finish,
	initialState,
	outcome,
	preflight,
	progressLine,
	sameTarget,
	splitModelRef,
} from "./flow.ts";
import { msgEnhance } from "./messages.ts";
import { resolveSystemPrompt, systemPromptWith, userContent } from "./prompt.ts";
import type { EnhanceConfig } from "./settings.ts";

/** A request older than this is aborted as timed out; the flow, not the setting, owns the number. */
const ENHANCE_TIMEOUT_MS = 60_000;

/** pi's widget key for the fallback progress line under the editor: one fixed key, so every exit path clears exactly what was shown. */
const ENHANCE_WIDGET_KEY = "cael-enhance";

/** The model fields the enhancement request needs; a structural subset of pi's `Model`, so tests and the wiring pass plain objects. */
export interface EnhanceModel {
	provider: string;
	id: string;
	name?: string;
	reasoning?: boolean;
	thinkingLevelMap?: Partial<Record<string, string | null>>;
}

/** Injectable I/O boundary for the enhancement flow: the model call and the prompt file. */
export interface EnhanceIO {
	stream(
		ctx: ExtensionContext,
		model: EnhanceModel,
		systemPrompt: string,
		userText: string,
		options: { reasoning: string | undefined; signal: AbortSignal },
	): Promise<EnhanceReply>;
	readPromptFile(path: string): string | undefined;
}

export interface EnhanceController extends FeatureRuntime<EnhanceConfig> {
	/** Runs or cancels the Alt+E prompt enhancement flow. */
	run(ctx: ExtensionContext): Promise<void>;
}

/**
 * The reason a failure toast names for a rejected model call: its message with control and format
 * characters stripped (cleanName's rule, so a hostile message cannot break the single-line layout),
 * capped because provider errors run to hundreds of characters and the toast must stay readable, and
 * "error" when the rejection carries no usable message at all.
 */
function enhanceFailureReason(error: unknown): string {
	const message = error instanceof Error ? cleanName(error.message) : "";
	if (message.length === 0) return "error";
	return message.length > 120 ? `${message.slice(0, 120)}…` : message;
}

/** The model a request goes to: the configured ref resolved over the catalogue, else pi's current model. */
function enhanceModelOf(c: ExtensionContext, configuredModel: string): EnhanceModel | undefined {
	const ref = configuredModel.trim();
	const providers = c.modelRegistry.getAll().map((m) => m.provider);
	const picked = ref.length > 0 ? splitModelRef(ref, providers) : undefined;
	const found = picked !== undefined ? c.modelRegistry.find(picked.provider, picked.id) : undefined;
	// Only a configured ref that names no catalogue entry warns; an empty ref silently means "current".
	if (ref.length > 0 && found === undefined) notify(c, "warning", msgEnhance.unknownModel(ref));
	// SAFETY: the registry's models carry pi's full Model shape; the flow reads only what EnhanceModel declares.
	return (found ?? c.model) as EnhanceModel | undefined;
}

export function createEnhance(deps: {
	io: EnhanceIO;
	timers: Timers;
	getConfig: () => EnhanceConfig;
}): EnhanceController {
	const { io, timers, getConfig } = deps;
	// Reset in place (finish/begin mutate), never reassigned — a const keeps stale copies impossible.
	const state = initialState();
	/** The frame the installed editor reads the progress from; it stays idle unless this feature owns the editor. */
	const frame: EnhanceFrame = newEnhanceFrame();
	/** pi's editor while enhancement is on; its repaint handle is what a progress tick calls. */
	const editor = enhanceEditor(frame);
	/** Where the active request last rendered its progress, so cleanup clears the exact surface even if editor ownership changes mid-request. */
	let progressMode: "editor" | "widget" | undefined;
	let tick: ReturnType<Timers["setInterval"]> | undefined;
	let timeout: ReturnType<Timers["setTimeout"]> | undefined;
	/** The context the host handed the last hook: `stop` and the timeout path need one to clean the frame. */
	let current: ExtensionContext | undefined;

	const stopTick = (): void => {
		if (tick !== undefined) timers.clearInterval(tick);
		tick = undefined;
	};
	const stopTimeout = (): void => {
		if (timeout !== undefined) timers.clearTimeout(timeout);
		timeout = undefined;
	};

	const showProgress = (status: string, c: ExtensionContext): void => {
		// Check ownership dynamically on each paint: another extension may install its own editor after session_start or mid-request.
		if (c.ui.getEditorComponent() === editor.factory) {
			if (progressMode === "widget") c.ui.setWidget(ENHANCE_WIDGET_KEY, undefined);
			progressMode = "editor";
			frame.line = status;
			editor.repaint();
			return;
		}
		if (progressMode === "editor") {
			frame.line = undefined;
			editor.repaint();
		}
		progressMode = "widget";
		c.ui.setWidget(
			ENHANCE_WIDGET_KEY,
			// A component, not a string array: pi indents string widgets by one column on each side, which would leave
			// the rule short of the editor's edges. The colour is the one pi paints this session's frame with.
			(_tui, theme) => ({
				render: (width: number) => [statusRule(width, status, frameColor(theme, c.thinkingLevel))],
				invalidate() {},
			}),
			{ placement: "belowEditor" },
		);
	};

	const clearProgress = (c: ExtensionContext | undefined): void => {
		if (progressMode === "editor") {
			frame.line = undefined;
			editor.repaint();
		} else if (progressMode === "widget") {
			c?.ui.setWidget(ENHANCE_WIDGET_KEY, undefined);
		}
		progressMode = undefined;
	};

	/** Resets request state, stops both timers and drops progress in one place so every exit path stays symmetric. */
	const teardown = (c: ExtensionContext | undefined): void => {
		finish(state);
		stopTick();
		stopTimeout();
		clearProgress(c);
	};

	const cancel = (toast: boolean): void => {
		if (state.status !== "enhancing") return;
		const controller = state.controller;
		// State resets before the abort: a reply the dead request still produces must find no snapshot and no controller.
		teardown(current);
		controller?.abort();
		if (toast && current !== undefined) notify(current, "info", msgEnhance.cancelled());
	};

	/** Installs EnhanceEditor when enabled and unclaimed, or releases it when disabled; never reconstructs an already-installed instance. */
	const syncEditor = (ui: ExtensionContext["ui"]): void => {
		const currentFactory = ui.getEditorComponent();
		if (getConfig().enabled) {
			// Install only when pi's default editor is active: re-calling setEditorComponent with our own factory
			// would reconstruct the editor and wipe undo history and cursor position, and taking over another
			// extension's editor would break its keybindings.
			if (currentFactory === undefined) ui.setEditorComponent(editor.factory);
			return;
		}
		// Release our editor back to pi when enhancement is disabled; leave any other extension's editor alone.
		if (currentFactory === editor.factory) ui.setEditorComponent(undefined);
	};

	const run = async (c: ExtensionContext): Promise<void> => {
		current = c;
		const cfg = getConfig();
		// The trigger order is fixed: mode and setting are refused before a second Alt+E can cancel,
		// and preflight is what decides whether the draft is an enhancement target at all.
		if (c.mode !== "tui") {
			notify(c, "info", msgEnhance.terminal());
			return;
		}
		if (!cfg.enabled) {
			notify(c, "warning", msgEnhance.off());
			return;
		}
		if (state.status === "enhancing") {
			cancel(true);
			return;
		}
		const pre = preflight(c.ui.getEditorText());
		if (!pre.ok) {
			notify(c, "warning", pre.message);
			return;
		}
		const model = enhanceModelOf(c, cfg.model);
		if (model === undefined) {
			notify(c, "warning", msgEnhance.noModel());
			return;
		}
		const draft = pre.draft;
		// "lowest" is per-model: a non-reasoning model gets undefined, and the I/O drops the key then.
		const reasoning = cfg.thinking === "lowest" ? lowestThinkingLevel(model) : cfg.thinking;
		const turns = cfg.context.enabled
			? recentTurns(c.sessionManager.getBranch(), {
					draft,
					maxTurns: cfg.context.turns,
					maxChars: cfg.context.maxChars,
				})
			: [];
		const systemPrompt = systemPromptWith(
			resolveSystemPrompt(
				cfg.systemPrompt,
				cfg.promptFile.length > 0 ? io.readPromptFile(cfg.promptFile) : undefined,
			),
			turns,
		);
		const userText = userContent(draft, turns);
		const turnCount = turns.length / 2;
		const startedAt = Date.now();
		// The request deliberately ignores ctx.signal: an agent Esc'd mid-run must not cancel a rewrite.
		const controller = new AbortController();
		begin(state, { sessionId: c.sessionManager.getSessionId(), draft }, controller);
		const paintProgress = (): void => {
			showProgress(progressLine(Date.now() - startedAt, spin++, "Alt+E"), c);
		};
		let spin = 0;
		paintProgress();
		stopTick();
		tick = timers.setInterval(paintProgress, 200);
		stopTimeout();
		// The timeout settles the request unconditionally before aborting: a provider whose promise never resolves
		// after an abort must not leave the line frozen forever, and a late reply lands on an already-finished flow.
		timeout = timers.setTimeout(() => {
			timeout = undefined;
			if (state.controller !== controller) return;
			teardown(current);
			controller.abort();
			notify(c, "warning", msgEnhance.timedOut());
		}, ENHANCE_TIMEOUT_MS);
		let reply: EnhanceReply | undefined;
		let failure: string | undefined;
		try {
			reply = await io.stream(c, model, systemPrompt, userText, { reasoning, signal: controller.signal });
		} catch (error) {
			failure = enhanceFailureReason(error);
		}
		// A cancelled, replaced or timed-out request owns nothing any more: its late reply lands nowhere, silently.
		if (state.controller !== controller) return;
		// The draft is read back from the editor, not held: whatever was typed since is not ours to overwrite.
		const target = sameTarget(state, { sessionId: c.sessionManager.getSessionId(), draft: c.ui.getEditorText() });
		const elapsed = Date.now() - startedAt;
		teardown(c);
		if (!target) {
			notify(c, "warning", msgEnhance.draftChanged());
			return;
		}
		const verdict = outcome(reply, draft, failure);
		if (verdict.type === "skip") {
			notify(c, "warning", verdict.message);
			return;
		}
		c.ui.setEditorText(verdict.text);
		notify(c, "info", msgEnhance.done(elapsed, turnCount, turnChars(turns)));
	};

	return {
		// A session with enhance on starts with the editor installed; a mid-session re-enable (an on-apply
		// after a disable) comes through here too.
		start: (ctx) => {
			current = ctx;
			syncEditor(ctx.ui);
		},
		// Every run reads getConfig() when it starts, so an apply needs no synchronisation here.
		stop: (ctx) => {
			current = ctx;
			// The toastless cancel: the feature is now disabled, and the panel already said so.
			cancel(false);
			syncEditor(ctx.ui);
		},
		shutdown: () => {
			// Outside the flow: the request just dies quietly, no toast, the editor left for pi to rebuild.
			cancel(false);
		},
		run,
	};
}
