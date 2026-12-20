import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ExtensionAPI, type ExtensionContext, getAgentDir } from "@earendil-works/pi-coding-agent";
import { type Level, notify } from "../core/index.ts";
import { type Collected, collect, type PanelDeps } from "./collect.ts";
import { msgPanel } from "./messages.ts";
import { legacyInEffect } from "./model.ts";

/** The version in an installed git package's manifest, when it can be read; absent otherwise. */
function installedVersion(source: string, agentDir: string): string | undefined {
	// `git:github.com/owner/repo` is installed at `<agent dir>/git/github.com/owner/repo/`.
	const parts = source
		.replace(/^git:/, "")
		.replace(/\.git$/, "")
		.split("/")
		.filter(Boolean);
	try {
		const manifest = JSON.parse(readFileSync(join(agentDir, "git", ...parts, "package.json"), "utf8")) as {
			version?: unknown;
		};
		return typeof manifest.version === "string" && manifest.version !== "" ? manifest.version : undefined;
	} catch {
		return undefined;
	}
}

/** The old status bar's version when it is declared but nobody answers for `statusBar`, else undefined. */
export function oldStatusBar(data: Collected["data"], agentDir: string = getAgentDir()): string | undefined {
	// The catalog lists the status bar even when nobody answered for it; only an answer counts as installed.
	if (data.entries.some((entry) => entry.id === "statusBar" && entry.confirmed)) return undefined;
	const source = data.packages.find((candidate) => /pi-prism-status-bar\/?$/.test(candidate));
	// A manifest that cannot be read still names the package, only without a version.
	return source === undefined ? undefined : (installedVersion(source, agentDir) ?? "");
}

/**
 * The two notices a session starts with (section 9 of the requirements): legacy values still in effect,
 * which point at `/cael`, and the old status bar installed next to Cael. Both are silent when there is
 * nothing to say, so a clean install never toasts.
 */
export async function startupNotices(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	deps: PanelDeps & { readonly busy: boolean },
): Promise<void> {
	const { data } = await collect(pi, ctx, deps);
	if (legacyInEffect(data) > 0) notify(ctx, "info" satisfies Level, msgPanel.legacyNotice);
	const version = oldStatusBar(data);
	if (version !== undefined) notify(ctx, "warning" satisfies Level, msgPanel.oldStatusBar(version));
}
