import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { setTimeout } from "node:timers/promises";
import type { KeybindingsManager as AppKeys, ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import {
	type Component,
	KeybindingsManager,
	ProcessTerminal,
	stripTerminalSequences,
	TUI_KEYBINDINGS,
	TuiMainScreen,
} from "@earendil-works/pi-tui";
import attention from "../../entries/attention.ts";
import display from "../../entries/display.ts";
import enhance from "../../entries/enhance.ts";
import panel from "../../entries/panel.ts";
import { createRig } from "../support/host.ts";
import { realTheme } from "../support/realTheme.ts";

async function until(ready: () => boolean, message: string): Promise<void> {
	const end = Date.now() + 3000;
	while (!ready()) {
		assert.ok(Date.now() < end, message);
		await setTimeout(5);
	}
}

// Import the real entries, not the panel facade: that facade evaluates pages the lazy opening may miss.
async function entryRig(t: TestContext) {
	const rig = createRig(t);
	rig.writeUser({ cael: { panel: { welcomeShown: true } } });
	const terminal = new (class extends ProcessTerminal {
		override get rows() {
			return 24;
		}
		override get columns() {
			return 100;
		}
		override hideCursor() {}
	})();
	const tui = new (class extends TuiMainScreen {
		override requestRender() {}
	})(terminal);
	const theme = await realTheme("dark");
	const keys = new KeybindingsManager(TUI_KEYBINDINGS) as AppKeys;
	const editorKeys: string[] = [];
	const makeEditor = (): Component => ({
		render: () => [],
		invalidate() {},
		handleInput: (key) => editorKeys.push(key),
	});
	const defaultEditor = makeEditor();
	let editor = defaultEditor;
	tui.setFocus(editor);
	let overlay: Component | undefined;
	const custom: ExtensionUIContext["custom"] = (factory, options) =>
		new Promise((resolve, reject) => {
			const mount = async () => {
				const component = await factory(tui, theme, keys, (value) => {
					handle?.hide();
					component.dispose?.();
					overlay = undefined;
					resolve(value);
				});
				const layout = options?.overlayOptions;
				const handle = tui.showOverlay(component, typeof layout === "function" ? layout() : layout);
				options?.onHandle?.(handle);
				overlay = component;
			};
			void mount().catch(reject);
		});
	const setEditor = rig.ctx.ui.setEditorComponent;
	Object.assign(rig.ctx.ui, {
		custom,
		setEditorComponent: (factory: unknown) => {
			setEditor(factory);
			// pi's setEditorComponent focuses the replacement editor even when an overlay is visible.
			editor = factory === undefined ? defaultEditor : makeEditor();
			tui.setFocus(editor);
		},
	});
	for (const entry of [enhance, display, attention, panel]) await entry(rig.pi);
	await rig.fire("session_start");
	return {
		...rig,
		tui,
		editorKeys,
		get editor() {
			return editor;
		},
		get overlay() {
			return overlay;
		},
		screen: () => overlay?.render(80).map(stripTerminalSequences).join("\n") ?? "",
		press: (key: string) => tui.getFocusedComponent()?.handleInput?.(key),
		open: async (args = "") => {
			const command = rig.command("cael", args);
			await until(() => overlay !== undefined, "/cael did not mount");
			return { command };
		},
	};
}

test("entry: toggling Prompt enhance keeps the panel focused and quitting focuses the replacement editor", async (t) => {
	const rig = await entryRig(t);
	for (const enabled of [false, true]) {
		const previous = rig.editor;
		const { command } = await rig.open();
		rig.press(" ");
		await until(() => rig.editor !== previous, "pi did not replace the editor");
		assert.equal(rig.tui.hasOverlay(), true);
		assert.ok(rig.tui.getFocusedComponent() === rig.overlay, "the visible panel lost keyboard focus");
		await until(
			() => rig.screen().includes(`Prompt enhance is ${enabled ? "on" : "off"}`),
			"the toggle did not settle",
		);
		rig.press("q");
		await command;
		assert.equal(rig.tui.hasOverlay(), false);
		assert.ok(rig.tui.getFocusedComponent() === rig.editor, "closing focused the old editor");
		rig.press("x");
		rig.press("\r");
		assert.deepEqual(rig.editorKeys.splice(0), ["x", "\r"]);
	}
});

test("entry: settings reached from home or by id show real rows and accept edits on the lazy path", async (t) => {
	const rig = await entryRig(t);
	const { command } = await rig.open();
	rig.press("l");
	assert.match(rig.screen(), /\/cael › Prompt enhance/);
	assert.match(rig.screen(), /Thinking depth/);
	rig.press("j");
	rig.press("j");
	rig.press("j");
	rig.press("\r");
	await until(() => rig.screen().includes("Attach conversation set to off"), "the settings edit did not settle");
	assert.equal(JSON.parse(rig.files().user).cael.enhance.context.enabled, false);
	rig.press("q");
	await command;
	for (const [id, label] of [
		["enhance", "Thinking depth"],
		["display", "Icons"],
		["attention", "Volume"],
	]) {
		const { command } = await rig.open(id);
		assert.ok(rig.screen().includes(label), `${id} did not render its setting ${label}`);
		rig.press("q");
		await command;
	}
});
