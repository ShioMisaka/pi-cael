// The enhance subsystem's one facade: everything outside `src/components/enhance/` imports from here
// only (`test/boundaries.test.ts` enforces the door).

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { runFeature } from "../../core/index.ts";
import { type EnhanceDeps, enhanceFeature } from "./feature.ts";

export { createEnhance, type EnhanceController, type EnhanceIO, type EnhanceModel } from "./controller.ts";
export type { EditorFactory, EnhanceFrame } from "./editor.ts";
export { type EnhanceDeps, enhanceFeature } from "./feature.ts";
export type { EnhanceReply } from "./flow.ts";
export { msgEnhance } from "./messages.ts";
export { CONTEXT_RULES, SYSTEM_PROMPT } from "./prompt.ts";
export { ENHANCE_TABLE, type EnhanceConfig } from "./settings.ts";

/** The entry's whole wiring: one call, from the guarded `start()`. */
export function enhance(pi: ExtensionAPI, deps: Partial<EnhanceDeps> = {}): void {
	runFeature(pi, enhanceFeature(deps));
}
