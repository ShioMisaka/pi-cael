import type { ThemeColor } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { fit, fmtDuration, type Seg, seg } from "../../core/index.ts";
import { type Kind, shownLabel, toolIcon } from "./classify.ts";
import type { Look } from "./describe.ts";
import type { DisplayConfig as Config } from "./settings.ts";
import type { Subject } from "./subject.ts";

// A row animates by the clock alone: pi re-renders a tool line on every argument delta and on every
// `invalidate()` from the controller's tick, so the frame a render shows is `frameAt(now)` for whatever
// `now` the caller passes in. No timer or clock lives in this file, which is what keeps it pure.

/** The ten braille frames, the same ones the tps meter's head and the enhance progress line spin through. Layout keeps its own copy, as `src/enhance/flow.ts` keeps its own: a one-line constant is cheaper than a dependency on another subsystem. */
export const SPIN: readonly string[] = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

/** The frame showing at `now`: 200 ms each, wrapping at ten. */
export function frameAt(now: number): string {
	return SPIN[Math.floor(now / 200) % SPIN.length]!;
}

// The footer's `fmtDuration` speaks in tenths of a second because it measures runs; a tool call is often done
// in a few dozen milliseconds, and `0.0s` says nothing.
export function durationText(ms: number): string {
	if (!Number.isFinite(ms)) return "0ms";
	const whole = Math.max(0, Math.round(ms));
	return whole < 1000 ? `${whole}ms` : fmtDuration(whole);
}

/** Where a call stands: still streaming or executing, succeeded, failed, or cut short before a result arrived. */
export type Mark = "running" | "ok" | "fail" | "interrupted";

/** The settled marks, each in its theme colour: success, error, and muted for a call that was cut short, since nothing went wrong with the tool. */
const MARKS: Record<Exclude<Mark, "running">, readonly [ThemeColor, string]> = {
	ok: ["success", "✓"],
	fail: ["error", "✗"],
	interrupted: ["muted", "⊘"],
};

/** What a row shows besides its look and the terminal width: the pieces `describe.ts` or `subject.ts` produced, plus the clock and the row's own indent. */
export interface HeaderInput {
	mark: Mark;
	/** The caller's clock, read once per render and passed in — a pure file must not call `Date.now()` itself. */
	now: number;
	kind: Kind;
	icons: Config["icons"];
	/** What the pill says: the tool's name, the tool an MCP proxy calls, or the agent a subagent ran. */
	label: string;
	/** `@server` for an MCP tool, "" for every other. */
	scope: string;
	/** The painted subject of the call; the lead is empty while the arguments have not produced one. */
	subject: Subject;
	/** The painted result metrics, already in display order. */
	metrics: readonly string[];
	/** Time since the call started executing, while it runs; this slot is taken over by the duration once the result lands. */
	elapsedMs: number | undefined;
	/** The call's total duration; unknown when pi was interrupted before a result arrived, in which case the slot stays empty. */
	durationMs: number | undefined;
	/** The row's left padding, pi's `outputPad`, so compact rows line up with pi's own boxes. */
	pad: number;
}

/**
 * When the row must shed, the lowest number goes first: the remaining arguments, item by item; then the
 * metrics; then the count of what was left out — "there is more" is worth more than how many lines it had —
 * and the duration last, so the row's shape never changes at the moment the result lands.
 */
const PRI = { trail: 30, metrics: 40, count: 45, duration: 50 } as const;

/** The widest a pill gets and still lines its subject up on one column: the cap, padding, glyph, space, five cells, padding, cap. */
const ALIGNED_PILL = 11;

/** Everything that comes before the subject: the pad, the mark, the identity, and the scope when there is one. */
interface Head {
	text: string;
	/** What joins the head to the subject: enough to line the subjects of short names up, two cells after a scope. */
	room: string;
	/** Where the subject starts, so an error note reads as part of the same row. */
	noteCol: number;
}

function headOf(h: HeaderInput, look: Look): Head {
	const [tone, glyph]: readonly [ThemeColor, string] =
		h.mark === "running" ? ["accent", frameAt(h.now)] : MARKS[h.mark];
	const mark = look.brush.fg(tone, glyph);
	const icon = toolIcon(h.kind, h.icons);
	const label = shownLabel(h.label);
	// Under ascii icons there is no glyph and no pill: the bold name alone leads the row, padded to five cells
	// so read's subject and bash's start on the same column; a longer name is itself.
	const bare = icon === "" && h.scope === "" && visibleWidth(label) < 5;
	const identity = icon === "" ? look.brush.bold(bare ? label.padEnd(5) : label) : look.pill(h.kind, icon, label);
	const lead = `${" ".repeat(h.pad)}${mark} ${identity}`;
	if (h.scope !== "")
		return { text: `${lead} ${look.brush.fg("muted", h.scope)}`, room: "  ", noteCol: visibleWidth(lead) + 1 };
	const room = icon === "" ? " " : `${" ".repeat(Math.max(1, ALIGNED_PILL - visibleWidth(identity)))}  `;
	return { text: lead, room, noteCol: visibleWidth(lead) + room.length };
}

export function headerLine(h: HeaderInput, look: Look, width: number): string {
	const head = headOf(h, look);
	const identity = seg(head.text, 100, { sticky: true });
	const subject = new Set<Seg>();
	const lead = h.subject.lead === "" ? undefined : seg(h.subject.lead, 100, { sticky: true });
	if (lead !== undefined) subject.add(lead);
	// The trail is one segment that shortens item by item before anything else goes, and ends as a dim `+N` count.
	const trail = (shown: number): Seg => {
		const items = h.subject.trail;
		const count = shown < items.length ? [look.brush.fg("dim", `+${items.length - shown}`)] : [];
		const text = [...items.slice(0, shown), ...count].join("  ");
		const made = seg(
			text,
			shown === 0 ? PRI.count : PRI.trail - (items.length - shown),
			shown > 0 ? { fallback: () => trail(shown - 1) } : {},
		);
		subject.add(made);
		return made;
	};
	const list: Seg[] = [
		identity,
		...(lead ? [lead] : []),
		...(h.subject.trail.length > 0 ? [trail(h.subject.trail.length)] : []),
	];
	const right: Seg[] = [];
	const metrics = h.metrics.join(look.brush.fg("dim", " · "));
	if (metrics !== "") right.push(seg(metrics, PRI.metrics));
	// A running call shows its elapsed time in the finished duration's slot, at the same priority.
	const ms = h.mark === "running" ? h.elapsedMs : h.durationMs;
	if (ms !== undefined) right.push(seg(look.brush.fg("dim", durationText(ms)), PRI.duration));
	// The left side is sticky: a narrow row sheds the rest of its arguments, then the metrics, then the count,
	// then the duration, and only a terminal narrower than the identity and the lead cuts those — one line at
	// every width, never wider than asked.
	return fit(
		list,
		width,
		(l, r) => (l === identity ? head.room : subject.has(l) || subject.has(r) ? "  " : look.brush.fg("dim", " · ")),
		undefined,
		right,
	);
}

/** The one-line error note under its header: the note arrives pre-painted by `errorNote`, so the only work here is cutting it to the width left of its indent, with `""` when nothing fits because bare indent spaces would render as a blank transcript line. The indent is the subject's start column, so an error reads as part of the same row rather than as a stray line. */
export function noteLine(h: HeaderInput, look: Look, note: string, width: number): string {
	const indent = headOf(h, look).noteCol;
	const noteText = truncateToWidth(note, width - indent, "…");
	return noteText === "" ? "" : `${" ".repeat(indent)}${noteText}`;
}
