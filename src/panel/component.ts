import type { Component } from "@earendil-works/pi-tui";
import type { Timers } from "../core/index.ts";
import type { Env, Result } from "./keys.ts";
import type { Model, Port } from "./model.ts";
import { PAD, WINDOW_MARGIN } from "./ui/box.ts";
import { accentOf, type Frame, type Painter, paint } from "./ui/paint.ts";
import { update } from "./update.ts";
import { view } from "./view.ts";

/** What the adapter needs from pi around the component: the terminal's size, a way to ask for a frame, and how to close. */
export interface PanelHost {
	readonly tui: { readonly terminal: { readonly rows: number }; requestRender(): void };
	readonly theme: Painter;
	done(): void;
}

/** The component plus the two doors the feature uses: the current model and a way to change it. */
export interface PanelComponent extends Component {
	readonly model: Model;
	patch(fn: (model: Model) => Model): void;
	dispose(): void;
}

/** One frame of the cursor transition; three of them take 48 ms, under the 50 ms a key press may take (B16, N3). */
const FRAME_MS = 16;

/**
 * pi's `Component` over the pure panel: every key is one `update` and every frame one `view`. The glow
 * ramp is the only timer in the panel, and it lives only while a transition runs — an idle panel holds
 * no timer at all (N3).
 */
export function panelComponent(initial: Model, host: PanelHost, env: Env, port: Port, timers: Timers): PanelComponent {
	let model = initial;
	let timer: object | number | undefined;
	const request = (): void => host.tui.requestRender();
	const patch = (fn: (current: Model) => Model): void => {
		model = fn(model);
		request();
	};
	const stopRamp = (): void => {
		if (timer !== undefined) timers.clearTimeout(timer);
		timer = undefined;
	};
	const frameAt = (glow: 0 | 1 | 2 | 3, next: () => void): void => {
		timer = timers.setTimeout(() => {
			model = { ...model, glow };
			request();
			timer = undefined;
			next();
		}, FRAME_MS);
	};
	const idle = (): void => undefined;
	// The marker goes from the theme's border colour to the accent in three steps; a new move restarts it.
	const ramp = (): void => {
		stopRamp();
		frameAt(1, () => frameAt(2, () => frameAt(3, idle)));
	};
	// The window leaves a row free above and below itself, and pi-tui cuts whatever goes past that.
	const heightOf = (): number => Math.max(1, host.tui.terminal.rows - 2 * WINDOW_MARGIN);
	const frameOf = (width: number): Frame => ({
		// pi-tui hands over the overlay's whole width; the two side borders and the blank column inside each are not the page's to use.
		width: Math.max(1, width - 2 - 2 * PAD),
		height: heightOf(),
		lang: env.lang,
		theme: host.theme,
		accent: accentOf(host.theme.appearance),
		keys: env.keys,
	});
	return {
		get model() {
			return model;
		},
		patch,
		// pi calls render for every frame with the current width; the height is read here too, so a resize is
		// followed by the very next frame without any event of its own (B11).
		render: (width) => {
			const rows = heightOf();
			if (rows !== model.height) model = { ...model, height: rows };
			const frame = frameOf(width);
			return view(model, frame).map((line) => paint(host.theme, line));
		},
		invalidate: () => undefined,
		handleInput: (data) => {
			const result: Result = update(model, data, env);
			// A key nothing answers changes nothing: no frame is asked for and no timer starts.
			if (result.model === model) return;
			model = result.model;
			if (model.glow === 0) ramp();
			else request();
			// The first task runs at once and the rest follow in order, unwatched: a task reports its own
			// failure through the hint line, and a switch's remove must precede its install.
			const [first, ...rest] = result.tasks;
			if (first === undefined) return;
			void rest.reduce((chain, task) => chain.then(() => task(port)), Promise.resolve(first(port)));
		},
		dispose: stopRamp,
	};
}
