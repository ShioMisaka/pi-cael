import { stripTerminalSequences, truncateToWidth } from "@earendil-works/pi-tui";
import { cleanName, glyph, NF } from "../../core/index.ts";
import type { DisplayConfig as Config } from "./settings.ts";

// The compact rows once drew pi's own eight tools and left every other tool to its own renderer, so one
// transcript held five dialects. Every tool now gets the same row, and this file is what the row knows about
// the tool it draws: which glyph family it belongs to, and what its pill and scope say.

/** The tool names pi ships with, in the order the compact rows list them. */
export const BUILT_INS = ["read", "bash", "powershell", "edit", "write", "grep", "find", "ls"] as const;

export type Builtin = (typeof BUILT_INS)[number];

// pi-lens-ignore: pass-through-wrappers — the type-guard shape is the subsystem's contract, not a wrapper around a call.
export function isBuiltin(toolName: string): toolName is Builtin {
	return (BUILT_INS as readonly string[]).includes(toolName);
}

/** The families of tool pi does not ship with. `mcp` is recognised by the registry and by name; the rest are words in a tool's name. */
export const EXTRA_KINDS = ["web", "mcp", "agent", "ask", "task", "tool"] as const;

export type ExtraKind = (typeof EXTRA_KINDS)[number];

/** A glyph family. A built-in tool is its own kind, because grep, find and ls never shared one glyph. */
export type Kind = Builtin | ExtraKind;

const GLYPHS = {
	read: NF.faFileText,
	bash: NF.codTerminal,
	powershell: NF.faChevronRight,
	edit: NF.faPencilSquareO,
	write: NF.faFloppyO,
	grep: NF.faSearch,
	find: NF.faFolderOpenO,
	ls: NF.faFolderO,
	web: NF.faGlobe,
	mcp: NF.faPlug,
	agent: NF.mdRobotOutline,
	ask: NF.faQuestionCircleO,
	task: NF.octChecklist,
	tool: NF.faPuzzlePiece,
} satisfies Record<Kind, number>;

/** Whether the rows draw this tool under a mode: `all` takes every tool, `compact` only pi's own, `off` none. */
export function covered(toolName: string, tools: Config["tools"]): boolean {
	return tools === "all" || (tools === "compact" && isBuiltin(toolName));
}

export const isShell = (kind: Kind): kind is "bash" | "powershell" => kind === "bash" || kind === "powershell";

/** The kind's glyph: under ascii icons there is none, and the bold name alone leads the row. */
export function toolIcon(kind: Kind, icons: Config["icons"]): string {
	return icons === "ascii" ? "" : glyph(GLYPHS[kind]);
}

/** What pi's registry says about a tool, narrowed to the one field the classification reads: `ToolInfo`'s `namespace`. */
export interface ToolRegistration {
	name: string;
	namespace?: { name: string; aliases?: readonly string[] };
}

/** What a row calls the tool it draws. */
export interface Identity {
	kind: Kind;
	/**
	 * The pill's text. An MCP tool called `<server>_<tool>` or `mcp__<server>__<tool>` keeps `<tool>` alone.
	 * Empty for an MCP namespace proxy (`mcp__<server>`), whose pill names the tool it calls and learns
	 * that from its arguments.
	 */
	label: string;
	/** `@server` for an MCP tool, "" for every other. */
	scope: string;
}

/** The widest a pill's text gets; a longer name is cut at the end, because the head is where a name says what it is. */
const LABEL_MAX = 20;

/** `truncateToWidth` closes a cut with a full reset, which would end the pill's tint and the name's bold one glyph early: the pill paints the text alone. */
export const shownLabel = (label: string): string => stripTerminalSequences(truncateToWidth(label, LABEL_MAX, "…"));

const MCP_NAME = /^mcp__(.+?)__(.+)$/;
const MCP_NAMESPACE = /^mcp__(.+)$/;

/**
 * The words that decide a kind pi does not ship with, matched as whole words of the tool's name — `tasks`
 * is not `ask` — with an optional plural. They are checked in this order, so `goal_questionnaire` asks and
 * `propose_goal_draft` is a task. `search` is deliberately absent: code search and web search share the
 * word, and a wrong globe is worse than a neutral puzzle piece.
 */
const KIND_WORDS: readonly (readonly [ExtraKind, readonly string[]])[] = [
	["agent", ["agent", "subagent", "workflow"]],
	["ask", ["ask", "question", "questionnaire", "confirm"]],
	["task", ["todo", "task", "goal", "plan"]],
	["web", ["web", "url", "http", "fetch", "browse", "reader", "download"]],
];

/** The words of a tool's name: split where the name itself splits, at `_`, `-` and digits, and at a camelCase step. */
const wordsOf = (name: string): string[] =>
	name
		.replace(/([a-z\d])([A-Z])/g, "$1 $2")
		.toLowerCase()
		.split(/[^a-z]+/)
		.filter(Boolean);

/**
 * An MCP tool's identity. The server names the scope, and it is known from wherever it can be: pi's own MCP
 * tools and pi-mcp-adapter's both register under a `mcp__<server>` namespace, and a name written
 * `mcp__<server>__<tool>` says it by itself, which is all a resumed session's rows have before the registry
 * has filled.
 */
function mcpIdentity(name: string, server: string, namespace: ToolRegistration["namespace"]): Identity {
	const scope = `@${server}`;
	const byName = MCP_NAME.exec(name);
	if (byName !== null && byName[1] === server && byName[2] !== "") return { kind: "mcp", label: byName[2]!, scope };
	// A tool flattened to `<server>_<tool>` keeps `<tool>` alone, under the namespace's own name or one of its aliases.
	const prefixes = [namespace?.name ?? `mcp__${server}`, server, ...(namespace?.aliases ?? [])];
	const tool = prefixes
		.map((prefix) => (name.startsWith(`${prefix}_`) ? name.slice(prefix.length + 1) : ""))
		.find(Boolean);
	// A name that is exactly the namespace is its proxy: the pill waits for the call's `tool` argument.
	return { kind: "mcp", label: tool ?? (name === `mcp__${server}` ? "" : name), scope };
}

/** The kind, pill and scope of a tool, by pi's registry first and by its name second. */
export function identify(toolName: string, registration: ToolRegistration | undefined): Identity {
	const name = cleanName(toolName);
	if (isBuiltin(name)) return { kind: name, label: name, scope: "" };
	const namespace = registration?.namespace;
	const server = MCP_NAMESPACE.exec(namespace?.name ?? "")?.[1] ?? MCP_NAME.exec(name)?.[1];
	if (server !== undefined) return mcpIdentity(name, server, namespace?.name === undefined ? undefined : namespace);
	const words = wordsOf(name);
	const kind =
		KIND_WORDS.find(([, list]) => list.some((word) => words.includes(word) || words.includes(`${word}s`)))?.[0] ??
		"tool";
	return { kind, label: name, scope: "" };
}
