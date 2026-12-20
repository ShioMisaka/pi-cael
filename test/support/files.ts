import type { FileState, JsonObject, ScopeFiles } from "../../src/core/index.ts";

export const ok = (root: JsonObject): FileState => ({ status: "ok", root });

export const files = (user: FileState, project: ScopeFiles["project"] = { status: "missing" }): ScopeFiles => ({
	paths: { user: "/home/u/.pi/agent/settings.json", project: "/repo/.pi/settings.json" },
	user,
	project,
});
