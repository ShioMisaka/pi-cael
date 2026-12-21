// The display FeatureSpec: the wire descriptor and the resolver and event wiring the old entry owned.
// The controller is created once per load inside `factory`, because pi resolves a resumed session's
// rows before session_start — the resolver must have a runtime to talk to from the first moment.

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { type FeatureSpec, SYSTEM_TIMERS, type Timers } from "../../core/index.ts";
import { CAEL_VERSION } from "../../version.ts";
import type { ToolRegistration } from "./classify.ts";
import { createDisplay, type DisplayController } from "./controller.ts";
import { DISPLAY_TABLE, type DisplayConfig } from "./settings.ts";

export interface DisplayDeps {
	readonly timers: Timers;
	/** What pi's registry knows about a tool by name; tests pass a fake, the feature reads `pi.getAllTools()`. */
	readonly registration?: (toolName: string) => ToolRegistration | undefined;
}

export function displayFeature(deps: Partial<DisplayDeps> = {}): FeatureSpec<DisplayConfig> {
	const timers = deps.timers ?? SYSTEM_TIMERS;
	// The context the wiring last saw: the controller reads it through `getCtx`, because the events that
	// drive it carry a context while the bus's apply messages do not.
	let current: ExtensionContext | undefined;
	// Definite-assignment is safe: `factory` runs once at load and `create` only ever runs afterwards,
	// when the host turns the feature on.
	let runtime: DisplayController | undefined;
	return {
		descriptor: {
			id: "display",
			kind: "component",
			title: DISPLAY_TABLE.title,
			version: CAEL_VERSION,
		},
		table: DISPLAY_TABLE,
		factory: (pi, handle) => {
			// `getAllTools()` builds a fresh list on every call, so nothing may call it per render for long:
			// the renderer asks about a tool only until the registry names it.
			const registration =
				deps.registration ?? ((name: string) => pi.getAllTools().find((tool) => tool.name === name));
			runtime = createDisplay({ timers, handle, getCtx: () => current, registration });
			pi.on("session_start", (_event, ctx) => {
				current = ctx;
			});
			// One resolver for the entry's whole life: the mode is read at resolve time, so an apply that
			// turns display off hands every future resolve back without re-registration.
			pi.registerToolRenderer((toolName, next) => runtime!.resolve(toolName, next));
			pi.on("tool_execution_start", (event, ctx) => {
				current = ctx;
				runtime!.onToolStart(event.toolCallId, event.toolName);
			});
			pi.on("tool_execution_end", (event, ctx) => {
				current = ctx;
				runtime!.onToolEnd(event.toolCallId);
			});
			// A row without a result is running while a run is on and cut short once it is over; pi offers
			// no per-run flag to read, so the controller keeps one from these two events.
			pi.on("agent_start", (_event, ctx) => {
				current = ctx;
				runtime!.onAgentStart();
			});
			pi.on("message_update", (event, ctx) => {
				if (event.message.role !== "assistant") return;
				current = ctx;
				const delta = event.assistantMessageEvent;
				if (delta.type === "thinking_delta") runtime!.onThinkingDelta(ctx);
				// Text and tool-call arguments are visible output: thinking is over either way.
				else if (delta.type === "text_delta" || delta.type === "toolcall_delta") runtime!.onVisibleDelta();
			});
			pi.on("message_end", (event, ctx) => {
				if (event.message.role !== "assistant") return;
				current = ctx;
				runtime!.onAssistantMessageEnd();
			});
			// pi drops its working indicator here, so a `Thinking…` left over from an Esc mid-thought would
			// linger into the next run — and rows in flight lose their tick with the run.
			pi.on("agent_end", (_event, ctx) => {
				current = ctx;
				runtime!.onAgentEnd();
			});
		},
		create: () => runtime!,
	};
}
