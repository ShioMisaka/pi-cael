import type { KeybindingsManager } from "@earendil-works/pi-coding-agent";
import { isKeyRelease, type Keybinding, matchesKey, parseKey } from "@earendil-works/pi-tui";
import { type Lang, type Localized, PROTOCOL_VERSION, pickText } from "../core/index.ts";
import { msgPanel } from "./messages.ts";
import { bodyHeight, cursorKey, type Model, type Page, reloadCount, type Task } from "./model.ts";
import type { Frame, Span } from "./ui/paint.ts";

/** The two calls the panel makes on pi's keybinding manager, so a test can hand in names without a TUI. */
export interface KeyNames {
	matches(data: string, keybinding: Keybinding): boolean;
	name(keybinding: Keybinding): string;
}

export interface Env {
	readonly lang: Lang;
	readonly keys: KeyNames;
}

/** Keys that are no pi action: typed text, single keys, and the two the requirements name by key. */
export type Literal =
	| "printable"
	| "any"
	| "enter"
	| "tab"
	| "space"
	| "ctrl+r"
	| "ctrl+l"
	| "ctrl+u"
	| "ctrl+d"
	| "left"
	| "right"
	| "backspace"
	| "j"
	| "k"
	| "h"
	| "l"
	| "q"
	| "g"
	| "shift+g"
	| "x"
	| "/";

export type Key = Keybinding | Literal;

/**
 * One row of the key table. A binding is both the dispatcher's rule and, when it carries a `label`, one
 * word of the hint line — so the hint can never name a key that does nothing (B16).
 */
export interface Binding {
	readonly key: Key;
	/**
	 * Keys that run this binding as well but are never named in the hint line: the vim keys are what the
	 * line shows, and the pi actions a user may have rebound keep working behind them.
	 */
	readonly also?: readonly Key[];
	readonly label?: Localized;
	when(model: Model): boolean;
	run(model: Model, env: Env, data: string): Result;
}

export interface Result {
	readonly model: Model;
	readonly tasks: readonly Task[];
}

/** What a page registers: its bindings, how many rows the cursor may reach and how many lines that takes, its body and the text its description area shows. */
export interface PageModule {
	readonly bindings: readonly Binding[];
	/** Rows the cursor may reach: a group heading or a line of plain text is drawn but never selected. */
	rows(model: Model): number;
	/** Lines the body draws, headings and plain text included; the window is laid out around this count. */
	lines(model: Model, frame: Frame): number;
	/** The page's body: at most `rows` lines with the cursor's row among them, and never padded past its last row. */
	view(model: Model, frame: Frame, rows: number): readonly (readonly Span[])[];
	describe(model: Model, frame: Frame): readonly Localized[];
	/** The legend line while the cursor is on a row with something to explain; absent when there is nothing. */
	legend?(model: Model, frame: Frame): string | undefined;
	/** Where a setting sits in the list, for a page opened with a focus; negative when it is not there. */
	locate?(model: Model, key: string): number;
}

const pages = new Map<Page["kind"], PageModule>();
let modeBindings: readonly Binding[] = [];

export const registerPage = (kind: Page["kind"], page: PageModule): void => {
	pages.set(kind, page);
};

/** The bindings of the open mode; the mode module registers them once at load. */
export const registerMode = (bindings: readonly Binding[]): void => {
	modeBindings = bindings;
};

export const pageModule = (kind: Page["kind"]): PageModule | undefined => pages.get(kind);
export const rowCount = (model: Model): number => pages.get(model.page.kind)?.rows(model) ?? 0;
/** Lines the page's body draws, headings and plain text included; the window's height is shared around this count. */
export const lineCount = (model: Model, frame: Frame): number => pages.get(model.page.kind)?.lines(model, frame) ?? 0;

/** With a mode open only its keys act; otherwise the page's own bindings come before the global ones. */
export function activeBindings(model: Model): readonly Binding[] {
	// An operation in progress leaves only Esc, which cancels it; an entry on another protocol is read-only
	// and leaves only Esc, which goes back.
	if (model.working) return WORKING;
	if (lockedOn(model)) return LEAVING;
	if (model.mode !== undefined) return modeBindings;
	const own = pages.get(model.page.kind)?.bindings ?? [];
	// A page where any key acts — the welcome — leaves nothing to the global keys: they could never fire behind
	// it, so the hint line must not name them.
	return own.some((binding) => binding.key === "any") ? own : [...own, ...GLOBAL];
}

/** An entry that speaks another protocol version: its page shows what it has and edits nothing. */
export function lockedOn(model: Model): boolean {
	if (model.page.kind !== "settings") return false;
	const id = model.page.id;
	return model.data.entries.some(
		(entry) => entry.id === id && entry.protocol !== undefined && entry.protocol !== PROTOCOL_VERSION,
	);
}

const WORKING: readonly Binding[] = [
	{
		key: "tui.select.cancel",
		label: msgPanel.cancelOp,
		when: () => true,
		run: (model) => ({ model, tasks: [(port) => port.cancelOp()] }),
	},
];

const LEAVING: readonly Binding[] = [
	{ key: "tui.select.cancel", label: msgPanel.back, when: () => true, run: (model) => back(model) },
];

const LITERALS: ReadonlySet<string> = new Set<Literal>([
	"printable",
	"any",
	"enter",
	"tab",
	"space",
	"ctrl+r",
	"ctrl+l",
	"left",
	"right",
	"backspace",
	"j",
	"k",
	"h",
	"l",
	"q",
	"g",
	"shift+g",
	"x",
	"ctrl+u",
	"ctrl+d",
	"/",
]);

const LITERAL_NAMES: Record<Literal, string> = {
	printable: "",
	any: "",
	enter: "enter",
	tab: "tab",
	space: "space",
	"ctrl+r": "ctrl+r",
	"ctrl+l": "ctrl+l",
	left: "left",
	right: "right",
	backspace: "backspace",
	"ctrl+u": "ctrl+u",
	"ctrl+d": "ctrl+d",
	j: "j",
	// The two movement keys share one word in the hint line.
	k: "j/k",
	h: "h",
	l: "l",
	q: "q",
	g: "g",
	"shift+g": "G",
	x: "x",
	"/": "/",
};

const isLiteral = (key: Key): key is Literal => typeof key === "string" && LITERALS.has(key);

/** pi's own key id as the hint line spells it: the two long names are shortened, everything else stands. */
function displayName(keyId: string): string {
	if (keyId === "escape") return "esc";
	if (keyId === "return") return "enter";
	return keyId;
}

/** The real `KeyNames` over the host's manager: the user's own keys, as `getKeys` reports them. */
export const keyNamesOf = (manager: Pick<KeybindingsManager, "matches" | "getKeys">): KeyNames => ({
	matches: (data, keybinding) => manager.matches(data, keybinding),
	name: (keybinding) => displayName(manager.getKeys(keybinding)[0] ?? keybinding),
});

/** The text a printable key types, or undefined for actions, control keys and release events. */
export function printable(data: string): string | undefined {
	const parsed = parseKey(data);
	// pi-tui names a single control character too (`backspace`), so a one-character name is not always text.
	if (parsed !== undefined) return parsed.length === 1 && (parsed.codePointAt(0) ?? 0) >= 0x20 ? parsed : undefined;
	// A non-ASCII character arrives whole and has no key id: anything that is neither an escape nor a control is text.
	// A control character arrives whole as well: Backspace and Escape are not text.
	if (data === "" || data.startsWith("\x1b")) return undefined;
	const plain = [...data].every((char) => {
		const code = char.codePointAt(0) ?? 0;
		return code >= 0x20 && code !== 0x7f;
	});
	return plain ? data : undefined;
}

/** Whether `data` is the binding's key; a release never matches, since the press already acted. */
export function matches(env: Env, binding: Binding, data: string): boolean {
	if (isKeyRelease(data)) return false;
	return [binding.key, ...(binding.also ?? [])].some((key) => {
		if (!isLiteral(key)) return env.keys.matches(data, key);
		if (key === "any") return true;
		if (key === "printable") return printable(data) !== undefined;
		if (key === "space") return data === " ";
		return matchesKey(data, key);
	});
}

/** What the hint line calls the key: a literal by its own name, an action by the user's key for it. */
export function keyName(env: Env, key: Key): string {
	return isLiteral(key) ? LITERAL_NAMES[key] : env.keys.name(key);
}

/**
 * The labelled bindings that apply right now, in reading order: typing first, then the page's own actions,
 * then scope, then back — the order of the requirements' mock-ups.
 */
export function labelled(model: Model, env: Env): readonly { name: string; text: string }[] {
	// The order of the requirements' mock-ups: the page's own keys, moving, entering, searching, scope, back, quit.
	const rank = (binding: Binding): number => {
		const order: readonly Key[] = ["enter", "l", "k", "g", "shift+g", "/", "tab", "h", "q"];
		const at = order.indexOf(binding.key);
		return at === -1 ? 0.5 : at;
	};
	return activeBindings(model)
		.filter((binding) => binding.label !== undefined && binding.when(model))
		.sort((a, b) => rank(a) - rank(b))
		.map((binding) => {
			const name = keyName(env, binding.key);
			const label = binding.label as Localized;
			// Typing has no key of its own: the line reads "type to search" with nothing in front of it.
			return { name, text: name === "" ? pickText(label, env.lang) : `${name} ${pickText(label, env.lang)}` };
		});
}

export const cursorOf = (model: Model): number => model.cursors[cursorKey(model.page)] ?? 0;

/** The model with its page's cursor moved to `index`; a move starts the cursor transition. */
export const withCursor = (model: Model, index: number): Model => ({
	...model,
	cursors: { ...model.cursors, [cursorKey(model.page)]: index },
	glow: 0,
});

/** The cursor kept inside the list: a search or a refresh may have shortened it since the last move. */
export function clamp(model: Model): Model {
	const key = cursorKey(model.page);
	const current = model.cursors[key] ?? 0;
	const next = Math.min(current, Math.max(0, rowCount(model) - 1));
	return next === current ? model : { ...model, cursors: { ...model.cursors, [key]: next } };
}

/** The model with its page's cursor moved by `delta` rows, stopped at either end of the list. */
export function move(model: Model, delta: number): Model {
	const key = cursorKey(model.page);
	const current = model.cursors[key] ?? 0;
	const next = Math.max(0, Math.min(rowCount(model) - 1, current + delta));
	return next === current ? model : withCursor(model, next);
}

/** Leave the page for another one: the current page goes on the way back and the search does not travel. */
export function enter(model: Model, page: Page): Model {
	// A page opened with a focus lands its cursor on that setting (B2); the search that named it does not travel.
	const focus = page.kind === "settings" ? page.focus : undefined;
	const at = focus === undefined ? -1 : (pages.get("settings")?.locate?.({ ...model, search: "" }, focus) ?? -1);
	const cursors = at >= 0 ? { ...model.cursors, [cursorKey(page)]: at } : model.cursors;
	return { ...model, page, back: [...model.back, model.page], search: "", glow: 0, cursors };
}

/** Esc as the requirements fix it: clear the search, else go back one page, else close (B1, B16). */
export function back(model: Model): Result {
	if (model.search !== "") return { model: { ...model, search: "" }, tasks: [] };
	const previous = model.back.at(-1);
	if (previous === undefined) return { model, tasks: [(port) => port.close()] };
	return { model: { ...model, page: previous, back: model.back.slice(0, -1), glow: 0 }, tasks: [] };
}

/** Tab flips the scope; an untrusted project is never selected, and the hint says why (B6, C5). */
export function flipScope(model: Model): Model {
	if (model.scope === "user" && !model.data.trusted) {
		return { ...model, hint: { kind: "info", text: msgPanel.untrustedProject } };
	}
	return { ...model, scope: model.scope === "user" ? "project" : "user" };
}

/** The keys that work on every page: moving through the list, typing to search, scope and back. */
/** Whether the page's list is one a search narrows. */
export const searchable = (model: Model): boolean => model.page.kind === "home" || model.page.kind === "settings";

/** The keys that work on every page: moving through the list, searching, scope, back and quit. */
export const GLOBAL: readonly Binding[] = [
	{
		key: "k",
		label: msgPanel.move,
		also: ["tui.select.up"],
		when: () => true,
		run: (model) => ({ model: move(model, -1), tasks: [] }),
	},
	{ key: "j", also: ["tui.select.down"], when: () => true, run: (model) => ({ model: move(model, 1), tasks: [] }) },
	// `g` waits for the next key: another `g` goes to the top, anything else is handled as itself.
	{
		key: "g",
		when: (model) => model.chord === undefined,
		run: (model) => ({ model: { ...model, chord: "g" }, tasks: [] }),
	},
	{
		key: "g",
		when: (model) => model.chord === "g",
		run: (model) => ({ model: withCursor(model, 0), tasks: [] }),
	},
	{
		key: "shift+g",
		when: () => true,
		run: (model) => ({ model: withCursor(model, Math.max(0, rowCount(model) - 1)), tasks: [] }),
	},
	{
		key: "ctrl+u",
		also: ["tui.select.pageUp"],
		when: () => true,
		run: (model) => ({ model: move(model, -bodyHeight(model)), tasks: [] }),
	},
	{
		key: "ctrl+d",
		also: ["tui.select.pageDown"],
		when: () => true,
		run: (model) => ({ model: move(model, bodyHeight(model)), tasks: [] }),
	},
	{
		key: "/",
		label: msgPanel.searchKey,
		when: (model) => model.mode === undefined && searchable(model),
		run: (model) => ({ model: { ...model, mode: { kind: "search" } }, tasks: [] }),
	},
	{ key: "tab", label: msgPanel.scopeKey, when: () => true, run: (model) => ({ model: flipScope(model), tasks: [] }) },
	{
		key: "ctrl+l",
		label: msgPanel.reload,
		when: (model) => model.mode === undefined && reloadCount(model) > 0,
		run: (model) => ({ model: confirmReload(model), tasks: [] }),
	},
	{ key: "h", label: msgPanel.back, also: ["tui.select.cancel"], when: () => true, run: (model) => back(model) },
	{ key: "q", label: msgPanel.quit, when: () => true, run: (model) => ({ model, tasks: [(port) => port.close()] }) },
];

/** The reload confirmation: the consequences first, and a running agent turns "now" into "after this run" (B19). */
export function confirmReload(model: Model): Model {
	const busy = model.data.busy;
	const lines = [msgPanel.reloadQuestion, ...msgPanel.reloadConsequences, ...(busy ? [msgPanel.reloadBusy] : [])];
	return {
		...model,
		mode: {
			kind: "confirm",
			lines,
			yes: [(port) => (busy ? port.reloadWhenIdle() : port.reload())],
		},
	};
}
