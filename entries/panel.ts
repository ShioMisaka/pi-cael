import { type EntrySpec, guardedEntry } from "../src/core/index.ts";
import { PANEL_TABLE } from "../src/panel/settings.ts";
import { CAEL_VERSION, MIN_PI_VERSION } from "../src/version.ts";

const spec: EntrySpec = {
	id: "panel",
	kind: "component",
	title: PANEL_TABLE.title,
	version: CAEL_VERSION,
	minPi: MIN_PI_VERSION,
	table: PANEL_TABLE,
	// The panel's code loads inside start, so a module that throws while evaluating is the guard's to catch.
	start: async (pi) => {
		const { runFeature } = await import("../src/core/index.ts");
		const { panelFeature } = await import("../src/panel/index.ts");
		runFeature(pi, panelFeature());
	},
};

export default guardedEntry(spec);
