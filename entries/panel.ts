import { type EntrySpec, guardedEntry, runFeature } from "../src/core/index.ts";
import { PANEL_TABLE } from "../src/panel/settings.ts";
import { CAEL_VERSION, MIN_PI_VERSION } from "../src/version.ts";

const spec: EntrySpec = {
	id: "panel",
	kind: "component",
	title: PANEL_TABLE.title,
	version: CAEL_VERSION,
	minPi: MIN_PI_VERSION,
	table: PANEL_TABLE,
	// The wiring loads inside start, so a module that throws while evaluating is the guard's to catch. It is the
	// feature's own file, not the facade: the facade re-exports the whole UI, which loads when /cael first runs.
	start: async (pi) => {
		const { panelFeature } = await import("../src/panel/feature.ts");
		runFeature(pi, panelFeature());
	},
};

export default guardedEntry(spec);
