import { ATTENTION_TABLE } from "../src/components/attention/settings.ts";
import { guardedEntry } from "../src/core/index.ts";
import { CAEL_VERSION, MIN_PI_VERSION } from "../src/version.ts";

export default guardedEntry({
	id: "attention",
	kind: "component",
	title: ATTENTION_TABLE.title,
	version: CAEL_VERSION,
	minPi: MIN_PI_VERSION,
	table: ATTENTION_TABLE,
	// The feature loads in here, not at the top: a module that throws while evaluating is then the
	// guard's to catch, because pi exits when an extension throws while loading (F3).
	start: async (pi) => (await import("../src/components/attention/index.ts")).attention(pi),
});
