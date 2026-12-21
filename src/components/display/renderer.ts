import { homedir } from "node:os";
import type { Theme, ToolRenderers } from "@earendil-works/pi-coding-agent";
import {
	type Component,
	Container,
	getCapabilities,
	type TuiMouseEvent,
	wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
import { cleanName, plainBrush, safeFg } from "../../core/index.ts";
import { type Identity, identify, isBuiltin, type Kind, type ToolRegistration } from "./classify.ts";
import { argsOf, errorNote, interrupted, type Look, metricsOf, type ResultLike, resultTextOf } from "./describe.ts";
import { type HeaderInput, headerLine, type Mark, noteLine } from "./layout.ts";
import { pillOf } from "./pill.ts";
import type { DisplayConfig as Config } from "./settings.ts";
import { charMetrics, described, labelOf } from "./subject.ts";

// The runtime half of the display subsystem: for any tool at all, `rowRenderers` hands pi the renderer pair
// whose collapsed slots both feed one lazy header (the one-line row and its error note) and whose expanded
// slots show the tool's own rendering behind a left rail. Nothing here registers with pi — the controller
// owns that — and the two slots share the context's `state`, which is the only channel the result's verdict
// can reach the header through.

/** pi 1.7 exports the renderer signatures but not `ToolRenderContext` itself, so the context type is read back off the signature. */
export type RenderContext = Parameters<NonNullable<ToolRenderers["renderCall"]>>[2];

/** What the controller can ask of a row it tracks: redraw it, and tell it the run ended before its result came. */
export interface RowHooks {
	invalidate: () => void;
	interrupt: () => void;
}

/** What the renderer needs from outside the row: the icon set, the switches, pi's registry and a way to hand each row's hooks to the controller's tick. */
export interface RendererDeps {
	icons: () => Config["icons"];
	/** Read on every render: false hands the row back to pi's own component, so a row drawn compact redraws pi's way on its next render. */
	mine(): boolean;
	/** Whether an agent run is on: a row without a result is running while one is, and was cut short once none is. */
	running(): boolean;
	/** What pi's registry knows about the tool by this name: `undefined` while it knows nothing, which is also what a resumed session's rows see first. */
	registration(toolName: string): ToolRegistration | undefined;
	rowRendered(toolCallId: string, hooks: RowHooks): void;
}

/** Per-row state, shared between the two slots through pi's render context. pi initialises it to a bare `{}`, so every field must tolerate absence. */
export interface RowState {
	/** When execution started, set the way pi's `startToolTimer` sets its clock: the first render that sees `executionStarted`. */
	startedAt: number | undefined;
	/** When the run ended under this row, so an interrupted row's clock stops there instead of running on. */
	endedAt: number | undefined;
	/**
	 * What the final result contributes to the header, cleared again by a partial one. The duration and the error
	 * flag ride along because pi hands those to the *result* slot only — the header keeps the call context it was
	 * built with, so a row whose result landed between two call renders must still finish its line from this state.
	 */
	settled:
		| {
				metrics: string[];
				note: string;
				durationMs: number | undefined;
				failed: boolean;
				interrupted: boolean;
		  }
		| undefined;
	/** The tool's identity, kept once the registry has named the tool. */
	identity: Identity | undefined;
	/** The expanded call view behind the rail, kept so pi's renderer gets back the component it returned last time. */
	callInner?: Component;
	/** The expanded result view behind the rail. */
	resultInner?: Component;
}

/** The collapsed row: one line plus its error note, re-evaluated on every render, so the spinner, the elapsed time and whatever the result slot stored are always current. */
class Header implements Component {
	show: (width: number) => string[] = () => [];
	render(width: number): readonly string[] {
		// Every line closes with a full reset: a row cut by a narrow terminal must not leave its colour open into the next transcript line.
		return this.show(width)
			.filter((line) => line !== "")
			.map((line) => `${line}\x1b[0m`);
	}
	invalidate(): void {}
}

/** The expanded row: the tool's own component behind a left rail, so the verbose view still lines up with the compact rows. */
class Rail implements Component {
	inner: Component;
	pad: number;
	theme: Theme;
	constructor(inner: Component, pad: number, theme: Theme) {
		this.inner = inner;
		this.pad = pad;
		this.theme = theme;
	}
	render(width: number): readonly string[] {
		// The inner view loses two columns to the bar and its gap; at least one, so a degenerate width still renders.
		const inner = this.inner.render(Math.max(1, width - this.pad - 2));
		const bar = safeFg(this.theme, "borderMuted", "│");
		// The inner lines pass through verbatim — no background of their own and nothing trimmed away — so pi's Text
		// (which pads its lines with spaces) reads as a bare bar on blank lines and a tinted edit box keeps its padding.
		return inner.map((line) => `${" ".repeat(this.pad)}${bar} ${line}`);
	}
	handleMouse(event: TuiMouseEvent) {
		// The same shift past the padding pi's Box applies, so a click on the tool's own view lands where it points.
		return this.inner.handleMouse?.({ ...event, x: event.x - this.pad - 2 });
	}
	invalidate(): void {
		this.inner.invalidate();
	}
}

/** How one raw argument value prints: a string shows raw, everything else as JSON — pi's own choice of text for argument values. */
// pi-lens-ignore: no-unknown-parameters — the value is part of the `unknown` pi handed the renderer; there is no shape to parse before this check.
const argText = (value: unknown): string => {
	// pi-lens-ignore: no-runtime-typeof — the value is the `unknown` pi handed over; the runtime type is what picks raw text versus JSON.
	if (typeof value !== "string") return JSON.stringify(value) ?? String(value);
	return value.replace(/\t/g, "   ").replace(/\r/g, "");
};

/** pi's `formatToolCallWithArgs` in its expanded form, stood in for when no base renderer exists: the title, then every argument as an indented `key: value` line, wrapped at the width. */
// pi-lens-ignore: no-unknown-parameters — the arguments are the `unknown` pi handed the renderer; `argsOf` is the decode.
const fallbackCall = (tool: string, args: unknown, look: Look): Component => ({
	render: (width) => {
		const lines = [look.brush.bold(look.brush.fg("toolTitle", tool))];
		for (const [key, value] of Object.entries(argsOf(args))) {
			// A value's own newlines indent under its key, the way pi indents multi-line values.
			for (const [i, part] of argText(value).split("\n").entries())
				lines.push(`${i === 0 ? "  " : "    "}${key}: ${part}`);
		}
		return lines.flatMap((line) => wrapTextWithAnsi(line, width));
	},
	invalidate() {},
});

/** The raw result text in `toolOutput`, stood in for when no base renderer exists: what pi's own renderers start from. */
// pi-lens-ignore: no-unknown-parameters — the result is the `unknown` pi handed the renderer; `resultTextOf` is the decode.
const fallbackResult = (result: unknown, look: Look): Component => ({
	render: (width) => {
		const text = resultTextOf(result);
		return text === ""
			? []
			: text.split("\n").flatMap((line) => wrapTextWithAnsi(look.brush.fg("toolOutput", line), width));
	},
	invalidate() {},
});

/** The expanded slot's rail: reused through the slot's own last component, refreshed in case the theme, pad or inner view changed. */
const railFor = (ctx: RenderContext, inner: Component, theme: Theme): Rail => {
	const rail = ctx.lastComponent instanceof Rail ? ctx.lastComponent : new Rail(inner, ctx.outputPad, theme);
	rail.inner = inner;
	rail.pad = ctx.outputPad;
	rail.theme = theme;
	return rail;
};

/** The look a row paints with: the theme's brushes and pill, the terminal's link support and the session's directories. */
export function makeLook(theme: Theme, cwd: string): Look {
	return {
		brush: plainBrush(theme),
		pill: pillOf(theme),
		hyperlinks: getCapabilities().hyperlinks,
		cwd,
		home: homedir(),
	};
}

/**
 * The row's identity. A resumed session's rows render before pi has registered their tools, so a lookup that
 * found nothing is not kept: the next render asks again, and a row drawn from its name alone takes its kind
 * and scope from the registry once there is one. An identity the name settled by itself is final.
 */
function identityOf(toolName: string, state: RowState, deps: RendererDeps): Identity {
	if (state.identity !== undefined) return state.identity;
	const registration = deps.registration(toolName);
	const identity = identify(cleanName(toolName), registration);
	if (registration !== undefined || identity.kind === "mcp") state.identity = identity;
	return identity;
}

/** What the result contributes to the row. A built-in keeps its own counts; any other tool has its result's size, and on a failure nothing to count. */
// pi-lens-ignore: no-unknown-parameters — the arguments and the result are the `unknown` pi handed the renderer; `metricsOf` and `charMetrics` are the decode.
function metricsFor(kind: Kind, args: unknown, result: unknown, isError: boolean, look: Look): string[] {
	if (isBuiltin(kind)) return metricsOf(kind, args, result as ResultLike | undefined, isError, look);
	return isError ? [] : charMetrics(result as ResultLike | undefined, look);
}

/** What a final result settles the row with. A call pi cut short is not a failure: the row takes the interrupted mark, with no metrics and no note, and keeps the time the call took. */
// pi-lens-ignore: no-unknown-parameters — the arguments and the result are the `unknown` pi handed the renderer; `interrupted`, `metricsFor` and `errorNote` are the decode.
function settledOf(
	identity: Identity,
	args: unknown,
	result: unknown,
	isError: boolean,
	durationMs: number | undefined,
	look: Look,
) {
	if (isError && interrupted(result as ResultLike | undefined))
		return { metrics: [], note: "", durationMs, failed: false, interrupted: true };
	return {
		metrics: metricsFor(identity.kind, args, result, isError, look),
		note: isError ? errorNote(identity.kind, result as ResultLike | undefined, look) : "",
		durationMs,
		failed: isError,
		interrupted: false,
	};
}

/** What the header shows, read at render time: the verdict from the state the result slot wrote, the clock from the caller, and whether a run is still on. */
function headerInput(
	toolName: string,
	identity: Identity,
	ctx: RenderContext,
	state: RowState,
	deps: RendererDeps,
	look: Look,
	now: number,
): HeaderInput {
	const settled = state.settled;
	const mark: Mark =
		settled === undefined
			? deps.running()
				? "running"
				: "interrupted"
			: settled.failed
				? "fail"
				: settled.interrupted
					? "interrupted"
					: "ok";
	// A row that was cut short stops its clock where the run ended under it; one restored from a session that
	// never recorded a result has no time to show.
	const frozen =
		state.startedAt === undefined || state.endedAt === undefined ? undefined : state.endedAt - state.startedAt;
	return {
		mark,
		now,
		kind: identity.kind,
		icons: deps.icons(),
		label: labelOf(toolName, identity, ctx.args),
		scope: identity.scope,
		subject: described(identity, ctx.args, ctx.argsComplete, look),
		metrics: settled?.metrics ?? metricsFor(identity.kind, ctx.args, undefined, false, look),
		elapsedMs: mark === "running" && state.startedAt !== undefined ? now - state.startedAt : undefined,
		// While it runs the clock reads now; an interrupted row shows the time it froze at, a settled one its duration.
		durationMs: settled?.durationMs ?? (mark === "interrupted" ? frozen : undefined),
		pad: ctx.outputPad,
	};
}

/** The renderer pair for one tool: a lazy header while collapsed, the tool's own view behind a rail while expanded. */
export function rowRenderers(toolName: string, base: ToolRenderers | undefined, deps: RendererDeps): ToolRenderers {
	return {
		renderShell: "self",
		renderCall(args, theme, ctx) {
			// Not ours any more: the tool's own component again. The call goes through this same pair on the next render
			// after an apply, so a row that was drawn compact turns itself back without a new resolve.
			const look = makeLook(theme, ctx.cwd);
			if (!deps.mine()) {
				return base?.renderCall ? base.renderCall(args, theme, ctx) : fallbackCall(toolName, args, look);
			}
			const state = ctx.state as RowState;
			if (ctx.expanded) {
				// The tool's renderer gets back what it returned last time through the state; the rail itself is reused
				// through the slot's own last component, refreshed in case the theme, pad or inner view changed.
				const inner = base?.renderCall
					? base.renderCall(args, theme, { ...ctx, lastComponent: state.callInner })
					: fallbackCall(toolName, args, look);
				state.callInner = inner;
				return railFor(ctx, inner, theme);
			}
			// The registry is read here, inside the call pi wraps in its own try, never from the header at render time.
			const identity = identityOf(toolName, state, deps);
			// pi's `startToolTimer`: the clock starts at the first render that sees execution begin, never earlier.
			if (ctx.executionStarted && state.startedAt === undefined) state.startedAt = Date.now();
			deps.rowRendered(ctx.toolCallId, {
				invalidate: ctx.invalidate,
				interrupt: () => {
					state.endedAt ??= Date.now();
					ctx.invalidate();
				},
			});
			const header = ctx.lastComponent instanceof Header ? ctx.lastComponent : new Header();
			// Rebound on every call render so the header reads pi's latest context, while `state` is read at render
			// time: the result slot stores the verdict there without the header ever seeing the result's context.
			header.show = (width) => {
				const input = headerInput(toolName, identity, ctx, state, deps, look, Date.now());
				const lines = [headerLine(input, look, width)];
				// The note is shown only for a failure, indented under the summary so an error reads as part of the row.
				if (state.settled?.note && input.mark === "fail")
					lines.push(noteLine(input, look, state.settled.note, width));
				return lines;
			};
			return header;
		},
		renderResult(result, options, theme, ctx) {
			const look = makeLook(theme, ctx.cwd);
			if (!deps.mine()) {
				return base?.renderResult ? base.renderResult(result, options, theme, ctx) : fallbackResult(result, look);
			}
			const state = ctx.state as RowState;
			if (!options.expanded) {
				// A partial result clears the settled view so the row goes back to running; the final one stores it,
				// because the header may be rendered after this without ever seeing this result context again.
				state.settled = options.isPartial
					? undefined
					: settledOf(identityOf(toolName, state, deps), ctx.args, result, ctx.isError, ctx.durationMs, look);
				// The header carries everything, so the result slot itself renders nothing.
				return new Container();
			}
			const inner = base?.renderResult
				? base.renderResult(result, options, theme, { ...ctx, lastComponent: state.resultInner })
				: fallbackResult(result, look);
			state.resultInner = inner;
			return railFor(ctx, inner, theme);
		},
	};
}
