import assert from "node:assert/strict";
import { test } from "node:test";
import { stripTerminalSequences } from "@earendil-works/pi-tui";
import { type PanelComponent, type Port, painterOf, panelComponent } from "../../src/panel/index.ts";
import { ManualTimers } from "../support/host.ts";
import { env, frame, plain, start } from "../support/panel.ts";
import { realTheme } from "../support/realTheme.ts";

const renders: number[] = [];

function host(rows = 24): {
	tui: { terminal: { rows: number }; requestRender(): void };
	theme: ReturnType<typeof frame>["theme"];
	done(): void;
} {
	return {
		tui: {
			terminal: { rows },
			requestRender: () => {
				renders.push(1);
			},
		},
		theme: frame(80).theme,
		done: () => undefined,
	};
}

const port: Port = {
	set: async () => ({ ok: true }),
	clear: async () => ({ ok: true }),
	action: async () => undefined,
	notify: () => undefined,
	hint: () => undefined,
	patch: () => undefined,
	refresh: async () => undefined,
	reload: async () => undefined,
	reloadWhenIdle: async () => undefined,
	openCard: () => undefined,
	close: () => undefined,
	run: async () => ({ outcome: "installed" }),
	cancelOp: () => undefined,
};

const press = (component: PanelComponent, data: string): void => component.handleInput?.(data);

test("component: render follows the terminal's width and height on every frame", () => {
	const place = host(24);
	const component = panelComponent(start(), place, env(), port, new ManualTimers());
	const tall = component.render(80);
	assert.equal(tall.length, 24);
	for (const line of tall) assert.equal(stripTerminalSequences(line).length, 80);
	place.tui.terminal.rows = 12;
	const short = component.render(40);
	assert.equal(short.length, 12);
	for (const line of short) assert.equal(plain([{ text: stripTerminalSequences(line) }]).length, 40);
	assert.equal(component.model.height, 12);
});

test("component: a cursor move starts a three-frame glow ramp and dispose clears its timer", () => {
	const place = host();
	const timers = new ManualTimers();
	const component = panelComponent(start(), place, env(), port, timers);
	assert.equal(timers.pending(), 0);
	press(component, "\x1b[B");
	assert.equal(component.model.glow, 0);
	assert.equal(timers.pending(), 1);
	timers.tick(16);
	assert.equal(component.model.glow, 1);
	timers.tick(32);
	assert.equal(component.model.glow, 3);
	assert.equal(timers.pending(), 0);
	// An unhandled key changes nothing and starts nothing.
	renders.length = 0;
	press(component, "\x1b[97;5:3~");
	assert.equal(component.model.glow, 3);
	assert.equal(timers.pending(), 0);
	assert.equal(renders.length, 0);
	press(component, "\x1b[B");
	assert.equal(timers.pending(), 1);
	component.dispose();
	assert.equal(timers.pending(), 0);
});

test("component: the cursor row is painted with the accent once the transition has run out", async () => {
	const component = panelComponent(
		start(),
		{ ...host(), theme: painterOf(await realTheme("dark")) },
		env(),
		port,
		new ManualTimers(),
	);
	const line = component.render(80).find((text) => text.includes("Prompt enhance")) ?? "";
	// The cursor row is painted (its marker carries the accent) and the paint strips back to the plain row.
	assert.notEqual(line, stripTerminalSequences(line));
	assert.match(stripTerminalSequences(line), /^ {2}● Prompt enhance\s+enhance\s+on\s+›$/);
});

test("component: tasks run against the port and a close task ends the overlay", () => {
	let closed = 0;
	const component = panelComponent(
		start(),
		host(),
		env(),
		{
			...port,
			close: () => {
				closed += 1;
			},
		},
		new ManualTimers(),
	);
	press(component, "\x1b");
	assert.equal(closed, 1);
});
