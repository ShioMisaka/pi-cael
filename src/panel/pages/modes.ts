import type { Lang } from "../../core/index.ts";
import {
	FORMATS,
	getLeaf,
	type Localized,
	type PairConstraint,
	pickText,
	type SettingDef,
	type SettingTable,
	type SettingValue,
} from "../../core/index.ts";
import { type Binding, move, type Result, registerMode } from "../keys.ts";
import { msgPanel } from "../messages.ts";
import { cursorKey, type Entry, type Mode, type Model, pageEntry } from "../model.ts";
import type { Frame, Span } from "../ui/paint.ts";
import { fit } from "../ui/text.ts";
import { panelEntry } from "./about.ts";
import { editTasks } from "./edits.ts";
import { effectiveValue, lineCount } from "./values.ts";

export type Check =
	{ readonly ok: true; readonly value: SettingValue } | { readonly ok: false; readonly error: Localized };

/** The pair constraint `key` would break with `value`, judged against the entry's other effective numbers. */
export function pairViolation(
	table: SettingTable,
	values: unknown,
	key: string,
	value: number,
): PairConstraint | undefined {
	for (const constraint of table.constraints) {
		const [first, second] = constraint.keys;
		const other = first === key ? second : second === key ? first : undefined;
		if (other === undefined) continue;
		const otherValue = getLeaf(values, other);
		if (typeof otherValue !== "number") continue;
		const candidate = first === key ? value : otherValue;
		const limit = first === key ? otherValue : value;
		if (constraint.holds === "at-most" && candidate > limit) return constraint;
	}
	return undefined;
}

/** Whether typed text is a value the row accepts; a refusal names the rule it broke (B5). */
export function validate(entry: Entry, def: SettingDef, raw: string): Check {
	if (def.type === "integer") {
		if (!/^-?\d+$/.test(raw.trim())) return { ok: false, error: msgPanel.notANumber(raw) };
		const value = Number(raw);
		const { min, max } = def.range ?? { min: Number.NEGATIVE_INFINITY, max: Number.POSITIVE_INFINITY };
		if (value < min || value > max) return { ok: false, error: msgPanel.outOfRange(min, max, value) };
		const violation =
			entry.table !== undefined && entry.resolved !== undefined
				? pairViolation(entry.table, entry.resolved.values, def.key, value)
				: undefined;
		return violation === undefined ? { ok: true, value } : { ok: false, error: violation.message };
	}
	if (def.type === "string" || def.type === "text") {
		const value = def.type === "string" ? raw.trim() : raw;
		const format = def.format === undefined ? undefined : FORMATS[def.format];
		if (format !== undefined && !format.accepts(value))
			return { ok: false, error: msgPanel.invalidFormat(format.hint) };
		return { ok: true, value };
	}
	const options = (def.options as readonly string[] | undefined) ?? [];
	return options.includes(raw) ? { ok: true, value: raw } : { ok: false, error: msgPanel.notAnOption(raw) };
}

interface Target {
	readonly entry: Entry;
	readonly def: SettingDef;
}

const targetOf = (model: Model): Target | undefined => {
	// The about page edits the panel's own table, which is no row of the home list.
	const entry = pageEntry(model) ?? (model.page.kind === "about" ? panelEntry(model) : undefined);
	const mode = model.mode;
	if (entry === undefined || mode === undefined || mode.kind === "confirm" || mode.kind === "search") return undefined;
	const def = entry.table?.settings.find((row) => row.key === mode.key);
	return def === undefined ? undefined : { entry, def };
};

const is =
	(...kinds: readonly Mode["kind"][]) =>
	(model: Model): boolean =>
		model.mode !== undefined && kinds.includes(model.mode.kind);

/** Enter on a setting, by its type (B5): a boolean flips at once, an enum is chosen, a number or string is typed, a text points at the file. */
export function openEdit(model: Model, entry: Entry, def: SettingDef): Result {
	const current = effectiveValue(entry, def);
	if (def.type === "boolean") return { model, tasks: editTasks(model, entry, def, current !== true) };
	if (def.type === "enum") {
		const cursor = Math.max(0, ((def.options as readonly string[]) ?? []).indexOf(String(current)));
		return { model: { ...model, mode: { kind: "choose", key: def.key, cursor } }, tasks: [] };
	}
	if (def.type === "integer") {
		return {
			model: { ...model, mode: { kind: "int", key: def.key, buffer: String(current), typed: false } },
			tasks: [],
		};
	}
	if (def.type === "string")
		return { model: { ...model, mode: { kind: "str", key: def.key, buffer: String(current) } }, tasks: [] };
	const file = model.data.paths[model.scope];
	return {
		model: {
			...model,
			hint: { kind: "info", text: msgPanel.textInFile(pickText(def.label, model.lang), lineCount(current), file) },
		},
		tasks: [],
	};
}

/** Steps the integer buffer by one range step in `direction`, clamped to the range. */
function stepped(model: Model, direction: -1 | 1): Model {
	const mode = model.mode;
	const target = targetOf(model);
	if (mode?.kind !== "int" || target?.def.range === undefined) return model;
	const { step, min, max } = target.def.range;
	const current = /^-?\d+$/.test(mode.buffer) ? Number(mode.buffer) : Number(target.def.default);
	const next = Math.min(max, Math.max(min, current + direction * step));
	return { ...model, mode: { ...mode, buffer: String(next), typed: false } };
}

function typed(model: Model, data: string, digitsOnly: boolean): Model {
	const mode = model.mode;
	if ((mode?.kind !== "int" && mode?.kind !== "str") || data === "") return model;
	if (digitsOnly && !/^[-\d]$/.test(data)) return model;
	// Typing a number starts a new one: the first digit replaces what stepping or the file put there.
	if (mode.kind === "int" && !mode.typed) return { ...model, mode: { ...mode, buffer: data, typed: true } };
	return { ...model, mode: { ...mode, buffer: mode.buffer + data } };
}

function backspaced(model: Model): Model {
	const mode = model.mode;
	if (mode?.kind !== "int" && mode?.kind !== "str") return model;
	return {
		...model,
		mode: { ...mode, buffer: mode.buffer.slice(0, -1), ...(mode.kind === "int" ? { typed: true } : {}) },
	};
}

function moved(model: Model, delta: number): Model {
	const mode = model.mode;
	const target = targetOf(model);
	if (mode?.kind !== "choose" || target === undefined) return model;
	const count = (target.def.options as readonly string[]).length;
	return { ...model, mode: { ...mode, cursor: Math.max(0, Math.min(count - 1, mode.cursor + delta)) } };
}

/** Enter in a typing mode: a valid buffer is written and the mode closes; an invalid one stays with the reason. */
function committed(model: Model): Result {
	const mode = model.mode;
	const target = targetOf(model);
	if (mode === undefined || (mode.kind !== "int" && mode.kind !== "str") || target === undefined) {
		return { model, tasks: [] };
	}
	const check = validate(target.entry, target.def, mode.buffer);
	if (!check.ok) return { model: { ...model, hint: { kind: "fail", text: check.error } }, tasks: [] };
	return { model: { ...model, mode: undefined }, tasks: editTasks(model, target.entry, target.def, check.value) };
}

function chosen(model: Model): Result {
	const mode = model.mode;
	const target = targetOf(model);
	if (mode?.kind !== "choose" || target === undefined) return { model, tasks: [] };
	const option = (target.def.options as readonly string[])[mode.cursor];
	if (option === undefined) return { model, tasks: [] };
	// The panel's own language switches the page's language at once; every other edit only writes.
	const onWritten =
		target.entry.id === "panel" && target.def.key === "language"
			? (m: Model) => ({ ...m, lang: option as Lang })
			: undefined;
	return {
		model: { ...model, mode: undefined },
		tasks: editTasks(model, target.entry, target.def, option, onWritten),
	};
}

function confirmed(model: Model): Result {
	const mode = model.mode;
	if (mode?.kind !== "confirm") return { model, tasks: [] };
	return { model: { ...model, mode: undefined }, tasks: mode.yes };
}

/** The keys of an open mode; the page's own keys wait until it closes. */
/**
 * The keys while the search line is in use: every letter is text, so `j` and `k` type too; the arrows
 * still move, Enter ends the typing and keeps the filter, Esc clears it (B1).
 */
const SEARCH: readonly Binding[] = [
	{ key: "tui.select.up", when: is("search"), run: (model) => ({ model: step(model, -1), tasks: [] }) },
	{ key: "tui.select.down", when: is("search"), run: (model) => ({ model: step(model, 1), tasks: [] }) },
	{ key: "printable", when: is("search"), run: (model, _env, data) => ({ model: searched(model, data), tasks: [] }) },
	{
		key: "backspace",
		when: is("search"),
		run: (model) => ({ model: { ...model, search: model.search.slice(0, -1) }, tasks: [] }),
	},
	{
		key: "enter",
		label: msgPanel.searchDone,
		when: is("search"),
		run: (model) => ({ model: { ...model, mode: undefined }, tasks: [] }),
	},
	{
		key: "tui.select.cancel",
		label: msgPanel.cancel,
		when: is("search"),
		run: (model) => ({ model: { ...model, search: "", mode: undefined }, tasks: [] }),
	},
];

/** The keys of an open popup; the page's own keys wait until it closes. */
export const MODE: readonly Binding[] = [
	...SEARCH,
	{ key: "k", also: ["tui.select.up"], when: is("choose"), run: (model) => ({ model: moved(model, -1), tasks: [] }) },
	{ key: "j", also: ["tui.select.down"], when: is("choose"), run: (model) => ({ model: moved(model, 1), tasks: [] }) },
	{ key: "h", also: ["left"], when: is("int"), run: (model) => ({ model: stepped(model, -1), tasks: [] }) },
	{ key: "l", also: ["right"], when: is("int"), run: (model) => ({ model: stepped(model, 1), tasks: [] }) },
	{ key: "printable", when: is("int"), run: (model, _env, data) => ({ model: typed(model, data, true), tasks: [] }) },
	{ key: "printable", when: is("str"), run: (model, _env, data) => ({ model: typed(model, data, false), tasks: [] }) },
	{ key: "backspace", when: is("int", "str"), run: (model) => ({ model: backspaced(model), tasks: [] }) },
	{ key: "enter", also: ["l"], label: msgPanel.choose, when: is("choose"), run: chosen },
	{ key: "enter", label: msgPanel.save, when: is("int", "str"), run: committed },
	// Enter alone answers a confirmation: `l` does nothing, so a destructive yes is never a slip.
	{ key: "enter", label: msgPanel.yes, when: is("confirm"), run: confirmed },
	// `h` and `q` leave a choice or a confirmation; in a typed value they are letters.
	{
		key: "h",
		also: ["q", "tui.select.cancel"],
		label: msgPanel.cancel,
		when: is("choose", "confirm"),
		run: (model) => ({ model: { ...model, mode: undefined }, tasks: [] }),
	},
	{
		key: "tui.select.cancel",
		also: ["q"],
		label: msgPanel.cancel,
		when: is("int", "str"),
		run: (model) => ({ model: { ...model, mode: undefined }, tasks: [] }),
	},
];

/** One more character of the query: the list narrows as it is typed and the cursor returns to its top. */
function searched(model: Model, data: string): Model {
	const cursors = { ...model.cursors, [cursorKey(model.page)]: 0 };
	return { ...model, search: model.search + (data ?? ""), cursors };
}

/** The cursor moved while the search line stays in use. */
function step(model: Model, delta: number): Model {
	return { ...move({ ...model, mode: undefined }, delta), mode: { kind: "search" } };
}

/** The mode's box in the lower part of the page body, under the list it edits. */
export function modesView(model: Model, frame: Frame): readonly (readonly Span[])[] {
	const mode = model.mode;
	// The search line lives in the top border; it has no box of its own.
	if (mode === undefined || mode.kind === "search") return [];
	const { width } = frame;
	const t = (message: Localized): string => pickText(message, frame.lang);
	if (mode.kind === "confirm") return mode.lines.map((line) => [{ text: fit(`  ${t(line)}`, width) }]);
	const target = targetOf(model);
	if (target === undefined) return [];
	if (mode.kind === "choose") {
		const current = String(effectiveValue(target.entry, target.def));
		return (target.def.options as readonly string[]).map((option, at) => {
			const here = at === mode.cursor;
			return [
				{
					text: fit(`  ${here ? "›" : " "} ${option}${option === current ? " *" : ""}`, width),
					fg: here ? frame.accent : undefined,
					bold: here,
				},
			];
		});
	}
	const label = pickText(target.def.label, frame.lang);
	if (mode.kind === "int" && target.def.range !== undefined) {
		const { min, max, step } = target.def.range;
		const row = `  ${label}: ${mode.buffer}  ${t(msgPanel.range)} ${min}–${max} ${t(msgPanel.step)} ${step}`;
		return [[{ text: fit(row, width) }], [{ text: fit(`  ${t(msgPanel.enterSave)}`, width), fg: "muted" }]];
	}
	return [
		[{ text: fit(`  ${label}: ${mode.buffer}█`, width) }],
		[{ text: fit(`  ${t(msgPanel.typeHint)}`, width), fg: "muted" }],
	];
}

registerMode(MODE);
