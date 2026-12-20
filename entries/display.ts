import { DISPLAY_TABLE } from "../src/components/display/settings.ts";
import { guardedEntry } from "../src/core/index.ts";
import { CAEL_VERSION, MIN_PI_VERSION } from "../src/version.ts";

export default guardedEntry({
	id: "display",
	kind: "component",
	title: DISPLAY_TABLE.title,
	version: CAEL_VERSION,
	minPi: MIN_PI_VERSION,
	table: DISPLAY_TABLE,
	// The feature loads in here, not at the top: a module that throws while evaluating is then the
	// guard's to catch, because pi exits when an extension throws while loading (F3).
	start: async (pi) => (await import("../src/components/display/index.ts")).display(pi),
});
