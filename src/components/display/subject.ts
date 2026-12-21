import { stripTerminalSequences, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { cleanName, fmtTokens } from "../../core/index.ts";
import { type Identity, isBuiltin } from "./classify.ts";
import {
	argsOf,
	callSummary,
	hasImage,
	inlineText,
	type Look,
	type ResultLike,
	resultTextOf,
	truncatedWarning,
} from "./describe.ts";

// The subject and the outcome of a tool the rows have no rules for. pi hands a call's arguments over as
// `unknown`, and every extension and MCP server names its own, so the row reads them by shape alone: one
// argument leads and the rest follow as `key=value`, never a wrong guess, only a plainer row.

/** The keys that name what a call is about, in the order they win. A key only leads when its value is a string: a number is a setting, not the subject. */
const PRIMARY = [
	"query",
	"search_query",
	"q",
	"pattern",
	"url",
	"command",
	"path",
	"file_path",
	"file",
	"question",
	"objective",
	"description",
	"prompt",
	"code",
	"name",
	"id",
	"task_id",
	"tool",
] as const;

/** The fields a list of records names its first record by: questions, tasks, issues all carry one. */
const TITLE_KEYS = ["question", "title", "name", "label", "text"] as const;

/** The widest one `key=value` gets before it is cut; a list too long to show is counted instead. */
const ITEM_MAX = 24;

/** The subject of a call: the painted lead, and the painted remaining arguments in the order they were given. */
export interface Subject {
	lead: string;
	trail: readonly string[];
}

/** An argument worth a row's while: an empty string, `false`, `null` and an empty container all say nothing. */
const present = (value: unknown): boolean => {
	if (typeof value === "string") return value !== "";
	if (typeof value === "number") return Number.isFinite(value);
	if (value === true) return true;
	if (typeof value !== "object" || value === null) return false;
	return Object.keys(value).length > 0;
};

const quoted = (text: string, look: Look): string => look.brush.fg("dim", `"${inlineText(text)}"`);

/** `key=value` for one remaining argument: compact JSON for the value, `true` as the bare key, and a list or a record too big to show as a count in brackets, which is not a value and so takes no `=`. */
// pi-lens-ignore: no-unknown-parameters — the value is one argument of the `unknown` pi handed the renderer, and this function is the decode.
const item = (key: string, value: unknown, look: Look): string => {
	const whole = `${key}=${value === true ? "" : (JSON.stringify(value) ?? "")}`;
	let text: string;
	if (value === true) text = key;
	else if (visibleWidth(whole) <= ITEM_MAX) text = whole;
	else if (Array.isArray(value)) text = `${key}[${value.length}]`;
	else if (value !== null && typeof value === "object") text = `${key}{${Object.keys(value).length}}`;
	else text = truncateToWidth(whole, ITEM_MAX, "…");
	return look.brush.fg("dim", stripTerminalSequences(inlineText(text)));
};

/** The lead of a call, in this order: a string under one of the `PRIMARY` keys, then a record list's first title, then the first string argument. */
function leadOf(entries: readonly (readonly [string, unknown])[], look: Look): readonly [string, string] | undefined {
	const strings = entries.filter((pair): pair is readonly [string, string] => typeof pair[1] === "string");
	const primary = strings.find(([key]) => (PRIMARY as readonly string[]).includes(key));
	if (primary !== undefined) return [primary[0], quoted(primary[1], look)];
	for (const [key, value] of entries) {
		// A list of records says what it is about in its first record; the list itself then leaves the subject.
		const first = argsOf(Array.isArray(value) ? value[0] : undefined);
		for (const field of TITLE_KEYS) {
			const title = first[field];
			if (typeof title === "string" && title !== "") return [key, quoted(title, look)];
		}
	}
	return strings.length > 0 ? [strings[0]![0], quoted(strings[0]![1], look)] : undefined;
}

/** What a call is about, when all the row has is the shape of its arguments. */
export function subjectOf(args: unknown, look: Look): Subject {
	const entries = Object.entries(argsOf(args)).filter(([, value]) => present(value));
	const lead = leadOf(entries, look);
	return {
		lead: lead?.[1] ?? "",
		trail: entries.filter(([key]) => key !== lead?.[0]).map(([key, value]) => item(key, value, look)),
	};
}

/**
 * The subject of one call: pi's own summary for a built-in, the shape of the arguments for every other tool.
 * A proxy's own arguments only name the call it makes, so the call's arguments are the subject; an agent row
 * names its agent in the pill, so its description is all the subject holds.
 */
export function described(identity: Identity, args: unknown, argsComplete: boolean, look: Look): Subject {
	if (isBuiltin(identity.kind)) return { lead: callSummary(identity.kind, args, look), trail: [] };
	const a = argsOf(args);
	const source =
		identity.kind === "mcp" && identity.label === ""
			? argsOf(a.args)
			: identity.kind === "agent"
				? { description: a.description }
				: a;
	const subject = subjectOf(source, look);
	// While the arguments stream there is nothing to read yet, the same `...` a built-in shows for a missing path.
	return subject.lead === "" && !argsComplete ? { ...subject, lead: look.brush.fg("dim", "...") } : subject;
}

/**
 * The pill's text for one call. An MCP namespace proxy names the tool it calls, and an agent row the agent
 * that ran rather than the tool that ran it; both are arguments, so both arrive while the call streams, and
 * until then the pill shows the tool's own name.
 */
export function labelOf(toolName: string, identity: Identity, args: unknown): string {
	const a = argsOf(args);
	const named = (key: string): string | undefined =>
		typeof a[key] === "string" && a[key] !== "" ? cleanName(a[key] as string) : undefined;
	const fromCall =
		identity.kind === "mcp" && identity.label === ""
			? named("tool")
			: identity.kind === "agent"
				? named("subagent_type")
				: undefined;
	return fromCall ?? (identity.label === "" ? cleanName(toolName) : identity.label);
}

/** The size of a result the rows cannot count in any more meaningful way: its characters, in the footer's own buckets. */
export function charMetrics(result: ResultLike | undefined, look: Look): string[] {
	const text = stripTerminalSequences(resultTextOf(result));
	if (text === "") return hasImage(result) ? [look.brush.fg("dim", "image")] : [];
	return [
		look.brush.fg("dim", `${fmtTokens(Array.from(text).length)} chars`),
		...truncatedWarning(false, argsOf(result?.details), look),
	];
}
