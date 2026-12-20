// The display subsystem's one facade: everything outside `src/components/display/` imports from here
// only (`test/boundaries.test.ts` enforces the door).

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { runFeature } from "../../core/index.ts";
import { type DisplayDeps, displayFeature } from "./feature.ts";

export { createDisplay, type DisplayController } from "./controller.ts";
export { type DisplayDeps, displayFeature } from "./feature.ts";
export { DISPLAY_TABLE, type DisplayConfig } from "./settings.ts";

/** The entry's whole wiring: one call, from the guarded `start()`. */
export function display(pi: ExtensionAPI, deps: Partial<DisplayDeps> = {}): void {
	runFeature(pi, displayFeature(deps));
}
