import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { TestContext } from "node:test";
import type {
	ExtensionAPI,
	ExtensionContext,
	ToolRendererResolver,
	ToolRenderers,
} from "@earendil-works/pi-coding-agent";
import { type Bus, busOf, type SettingsPaths, settingsPaths, type Timers } from "../../src/core/index.ts";

/** The model fields the enhance flow reads; a structural subset of pi's `Model`, so tests pass plain objects. */
export interface RigModel {
	provider: string;
	id: string;
	name?: string;
	reasoning?: boolean;
	thinkingLevelMap?: Partial<Record<string, string | null>>;
}

/** The slice of pi's `ToolInfo` the tool rows read: a tool's name and the namespace it was registered under. */
export interface RigTool {
	name: string;
	namespace?: { name: string; aliases?: readonly string[] };
}

/** The context members the host reads, held mutable so a test can flip trust or the cwd between firings. */
export interface RigContext {
	mode: "tui" | "rpc" | "print" | "json";
	cwd: string;
	trusted: boolean;
	sessionName: string | undefined;
	sessionId: string;
	/** The session's message entries, newest last, as `getBranch()` serves them. */
	branch: unknown[];
	model: RigModel | undefined;
	thinkingLevel: string | undefined;
	isProjectTrusted(): boolean;
	sessionManager: {
		getSessionName(): string | undefined;
		getSessionId(): string;
		getBranch(): unknown[];
	};
	modelRegistry: {
		getAll(): RigModel[];
		find(provider: string, modelId: string): RigModel | undefined;
		streamSimple(model: unknown, context: unknown, options?: unknown): { result(): Promise<unknown> };
	};
	ui: {
		notify(message: string, level?: string): void;
		setTitle(title: string): void;
		setWorkingMessage(message?: string): void;
		getEditorText(): string;
		setEditorText(text: string): void;
		setEditorComponent(factory: unknown): void;
		getEditorComponent(): unknown;
		setWidget(key: string, content: unknown, options?: unknown): void;
	};
}

/**
 * The old harness's manual timers on a virtual clock: nothing fires on the wall clock, so a test stays
 * deterministic. `tick(ms)` advances the clock, running every callback that becomes due inside the
 * window in due order (an interval reschedules itself), and `pending()` counts live handles.
 */
export class ManualTimers implements Timers {
	private nextId = 0;
	private clock = 0;
	private readonly live = new Map<number, { fn: () => void; due: number; every: boolean; ms: number }>();

	setInterval(fn: () => void, ms: number): object {
		return this.schedule(fn, ms, true);
	}

	clearInterval(handle: object | number): void {
		this.cancel(handle);
	}

	setTimeout(fn: () => void, ms: number): object {
		return this.schedule(fn, ms, false);
	}

	clearTimeout(handle: object | number): void {
		this.cancel(handle);
	}

	tick(ms: number): void {
		const until = this.clock + ms;
		for (;;) {
			const due = [...this.live.entries()]
				.filter(([, timer]) => timer.due <= until)
				.sort(([, a], [, b]) => a.due - b.due)[0];
			if (due === undefined) break;
			const [id, timer] = due;
			this.clock = timer.due;
			this.live.delete(id);
			if (timer.every) this.schedule(timer.fn, timer.ms, true);
			timer.fn();
		}
		this.clock = until;
	}

	pending(): number {
		return this.live.size;
	}

	private schedule(fn: () => void, ms: number, every: boolean): object {
		const id = ++this.nextId;
		this.live.set(id, { fn, due: this.clock + ms, every, ms });
		return { id };
	}

	private cancel(handle: object | number): void {
		const id = typeof handle === "number" ? handle : (handle as { id: number }).id;
		this.live.delete(id);
	}
}

/** The one fixture for entries that talk to pi: a fake `ExtensionAPI` and `ExtensionContext`, a protocol bus, and the settings files the host will read. */
export interface Rig {
	readonly dir: string;
	readonly paths: SettingsPaths;
	readonly pi: ExtensionAPI;
	readonly bus: Bus;
	readonly sent: () => readonly { channel: string; data: unknown }[];
	readonly ctx: RigContext;
	readonly toasts: [text: string, level: string][];
	readonly commands: Map<
		string,
		{ description?: string; handler: (args: string, ctx: ExtensionContext) => Promise<void> | void }
	>;
	readonly shortcuts: Map<string, { description?: string; handler: (ctx: ExtensionContext) => Promise<void> | void }>;
	readonly renderers: ToolRendererResolver[];
	/** Every `pi.exec` call with its arguments. */
	readonly execs: { command: string; args: string[] }[];
	/** What the next exec answers, and whether it hangs until aborted, as a stuck child would. */
	readonly exec: { hangs: boolean; result: { stdout: string; stderr: string; code: number; killed: boolean } };
	readonly timers: ManualTimers;
	/** Every `ctx.ui.setTitle` argument, so a test reads the title history instead of a terminal. */
	readonly titles: string[];
	/** Every `ctx.ui.setWorkingMessage` call, `undefined` when pi's own status came back. */
	readonly workingMessages: (string | undefined)[];
	/** The editor draft plus the write list: `text` is the user's typing, `writes` what the flow set. */
	readonly editor: { text: string; writes: string[] };
	/** The last factory handed to `setEditorComponent`, `undefined` when pi's own editor is back. */
	readonly editorFactory: { current: unknown };
	/** The widget pi would be showing, keyed as `setWidget` keyed it; `undefined` content removes. */
	readonly widgets: Map<string, unknown>;
	readonly widgetOptions: Record<string, unknown>;
	/** The model catalogue `ctx.modelRegistry.getAll()` serves; a test mutates the array in place. */
	readonly models: RigModel[];
	/** The registry `pi.getAllTools()` serves; a test fills it in place the way an extension or an MCP server registers a tool. */
	readonly tools: RigTool[];
	/** What the registry's `streamSimple().result()` resolves to; a test replaces it to script a reply. */
	streamReply: unknown;
	/** The current model, mirrored onto `ctx.model`. */
	get model(): RigModel | undefined;
	set model(value: RigModel | undefined);
	/** Runs the registered tool-renderer resolvers the way pi would, `next()` ending at `base`. */
	resolve(toolName: string, base?: ToolRenderers): ToolRenderers | undefined;
	/** Renders a widget the way pi does: the factory gets (tui, theme), then the component gets a width. */
	renderWidget(key: string, width: number): string[];
	settings: unknown;
	fire(event: string, payload?: unknown): Promise<void>;
	command(name: string, args?: string): Promise<void>;
	files(): { user: string; project: string };
	writeUser(root: object): void;
	writeProject(root: object): void;
}

/**
 * Builds the rig the way pi would load an entry: the temporary directory holds the user settings file
 * and the project's, and is removed after the test. pi resolves the agent dir from the environment at
 * call time, so pointing `PI_CODING_AGENT_DIR` at the rig is what confines the host under test — which
 * derives its own paths from `ctx.cwd` — to the temporary files; node:test runs each file in its own
 * process, so the variable cannot leak between files, and the previous value is restored in `t.after`.
 */
export function createRig(
	t: TestContext,
	options?: { mode?: "tui" | "rpc" | "print" | "json"; trusted?: boolean },
): Rig {
	const dir = mkdtempSync(join(tmpdir(), "cael-host-"));
	const previous = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = dir;
	t.after(() => {
		if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = previous;
		rmSync(dir, { recursive: true, force: true });
	});

	const paths = settingsPaths(dir);
	const handlers = new Map<string, Array<(event: unknown, ctx: unknown) => unknown>>();
	const subscriptions = new Map<string, Array<(data: unknown) => void>>();
	const sent: { channel: string; data: unknown }[] = [];
	const commands = new Map<
		string,
		{ description?: string; handler: (args: string, ctx: ExtensionContext) => Promise<void> | void }
	>();
	const shortcuts = new Map<
		string,
		{ description?: string; handler: (ctx: ExtensionContext) => Promise<void> | void }
	>();
	const renderers: ToolRendererResolver[] = [];
	const toasts: [string, string][] = [];
	const execs: { command: string; args: string[] }[] = [];
	const exec = {
		hangs: false,
		result: { stdout: "Installed", stderr: "", code: 0, killed: false },
	};
	const titles: string[] = [];
	const workingMessages: (string | undefined)[] = [];
	const widgets = new Map<string, unknown>();
	const widgetOptions: Record<string, unknown> = {};
	const editorFactory = { current: undefined as unknown };
	const editorComponent = { current: undefined as unknown };
	const editor = { text: "", writes: [] as string[] };
	const models: RigModel[] = [];
	const tools: RigTool[] = [];
	let streamReply: unknown = { stopReason: "stop", content: [{ type: "text", text: "ENHANCED" }] };
	/** The least an editor needs from the app to be built and drawn: a frame colour and no key that matches. */
	const editorTheme = { borderColor: (text: string) => text, selectList: {} };
	const keybindings = { matches: () => false };
	const tui = { terminal: { rows: 30, columns: 100 }, requestRender: () => {} };

	const ctx: RigContext = {
		mode: options?.mode ?? "tui",
		cwd: dir,
		trusted: options?.trusted ?? false,
		sessionName: undefined,
		sessionId: "s1",
		branch: [],
		model: undefined,
		thinkingLevel: undefined,
		isProjectTrusted: () => ctx.trusted,
		sessionManager: {
			getSessionName: () => ctx.sessionName,
			getSessionId: () => ctx.sessionId,
			getBranch: () => ctx.branch,
		},
		modelRegistry: {
			getAll: () => models,
			find: (provider, modelId) => models.find((m) => m.provider === provider && m.id === modelId),
			// The flow reads only `.result()` off the stream, so a resolved value is all the registry needs.
			streamSimple: () => ({ result: async () => streamReply }),
		},
		ui: {
			notify: (message, level) => {
				toasts.push([message, level ?? "info"]);
			},
			setTitle: (title) => {
				titles.push(title);
			},
			setWorkingMessage: (message) => {
				workingMessages.push(message);
			},
			getEditorText: () => editor.text,
			// Only the flow's own writes are recorded; assigning `editor.text` stands for the user typing.
			setEditorText: (text) => {
				editor.text = text;
				editor.writes.push(text);
			},
			// pi's contract: the factory yields the component at once; undefined puts pi's default editor back.
			setEditorComponent: (factory) => {
				editorFactory.current = factory;
				editorComponent.current =
					typeof factory === "function"
						? (factory as (t: unknown, th: unknown, k: unknown) => unknown)(tui, editorTheme, keybindings)
						: undefined;
			},
			getEditorComponent: () => editorFactory.current,
			setWidget: (key, content, widgetSettings) => {
				// pi's contract: content undefined clears the widget, so the map mirrors what pi would show.
				if (content === undefined) widgets.delete(key);
				else widgets.set(key, content);
				if (widgetSettings !== undefined) widgetOptions[key] = widgetSettings;
			},
		},
	};
	// The fake stands in for two interfaces with many members each; one cast at the boundary keeps the
	// fakes plain objects while the host still sees pi's own types.
	const handlerCtx = ctx as unknown as ExtensionContext;

	let settingsValue: unknown = {};

	const pi = {
		on: (event: string, handler: (event: unknown, ctx: unknown) => unknown) => {
			const list = handlers.get(event) ?? [];
			list.push(handler);
			handlers.set(event, list);
			return () => {
				const current = handlers.get(event);
				const at = current?.indexOf(handler) ?? -1;
				if (at >= 0) current?.splice(at, 1);
			};
		},
		events: {
			on: (channel: string, handler: (data: unknown) => void) => {
				const list = subscriptions.get(channel) ?? [];
				list.push(handler);
				subscriptions.set(channel, list);
				return () => {
					const current = subscriptions.get(channel);
					const at = current?.indexOf(handler) ?? -1;
					if (at >= 0) current?.splice(at, 1);
				};
			},
			// pi.events is a synchronous broadcast; every emit is recorded so a test can read what any
			// extension answered, and the subscriber list is copied before the walk so a subscription
			// made during dispatch cannot turn the walk into an infinite loop.
			emit: (channel: string, data: unknown) => {
				sent.push({ channel, data });
				for (const handler of [...(subscriptions.get(channel) ?? [])]) handler(data);
			},
		},
		registerCommand: (
			name: string,
			registration: { description?: string; handler: (args: string, ctx: ExtensionContext) => Promise<void> | void },
		) => {
			commands.set(name, registration);
		},
		registerShortcut: (
			key: string,
			registration: { description?: string; handler: (ctx: ExtensionContext) => Promise<void> | void },
		) => {
			shortcuts.set(key, registration);
		},
		registerToolRenderer: (resolver: ToolRendererResolver) => {
			renderers.push(resolver);
		},
		getAllTools: () => tools,
		getSettings: () => settingsValue,
		exec: (command: string, args: string[], options?: { signal?: AbortSignal }) => {
			execs.push({ command, args });
			if (!exec.hangs) return Promise.resolve(exec.result);
			return new Promise((resolve) => {
				options?.signal?.addEventListener("abort", () => resolve({ ...exec.result, code: 1, killed: true }));
			});
		},
	} as unknown as ExtensionAPI;

	const write = (file: string, root: object): void => {
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, JSON.stringify(root, null, 2));
	};
	const textOf = (file: string): string => {
		try {
			return readFileSync(file, "utf8");
		} catch {
			return "";
		}
	};

	// pi walks the resolver list handing each a `next()` for the rest; the chain ends at the base pair
	// (or nothing), exactly the contract `registerToolRenderer` documents.
	const resolve = (toolName: string, base?: ToolRenderers): ToolRenderers | undefined => {
		const walk = (index: number): ToolRenderers | undefined =>
			index >= renderers.length ? base : renderers[index]!(toolName, () => walk(index + 1));
		return walk(0);
	};

	return {
		dir,
		paths,
		pi,
		bus: busOf(pi),
		sent: () => sent,
		ctx,
		toasts,
		commands,
		shortcuts,
		renderers,
		execs,
		exec,
		timers: new ManualTimers(),
		titles,
		workingMessages,
		editor,
		editorFactory,
		widgets,
		widgetOptions,
		models,
		tools,
		get streamReply() {
			return streamReply;
		},
		set streamReply(value) {
			streamReply = value;
		},
		get model() {
			return ctx.model;
		},
		set model(value: RigModel | undefined) {
			ctx.model = value;
		},
		resolve,
		renderWidget: (key, width) => {
			const factory = widgets.get(key) as
				| ((t: unknown, theme: unknown) => { render(w: number): string[] })
				| undefined;
			if (!factory) throw new Error(`no widget named ${key}`);
			return factory(tui, themeFake).render(width);
		},
		get settings() {
			return settingsValue;
		},
		set settings(value: unknown) {
			settingsValue = value;
		},
		// Handlers run in registration order and are awaited one by one, so an awaited fire() means every
		// synchronous and asynchronous handler for the event has finished.
		fire: async (event, payload) => {
			for (const handler of [...(handlers.get(event) ?? [])]) await handler(payload ?? {}, handlerCtx);
		},
		command: async (name, args) => {
			const registration = commands.get(name);
			if (!registration) throw new Error(`no command registered for ${name}`);
			await registration.handler(args ?? "", handlerCtx);
		},
		files: () => ({ user: textOf(paths.user), project: textOf(paths.project) }),
		writeUser: (root) => write(paths.user, root),
		writeProject: (root) => write(paths.project, root),
	};
}

/** A stand-in theme for rendering widgets: every colour passes through untouched, as the rig's tests never assert paint. */
const themeFake = {
	appearance: "dark",
	fg: (_c: unknown, text: string) => text,
	bg: (_c: unknown, text: string) => text,
	bold: (text: string) => text,
};
