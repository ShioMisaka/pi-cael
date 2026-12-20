import { type Localized, localized, PROTOCOL_VERSION } from "../../core/index.ts";
import { confirmReload, type Result } from "../keys.ts";
import { msgPanel } from "../messages.ts";
import type { Entry, Model, Task } from "../model.ts";
import { type OpResult, opCommand, type PluginOp, shortSource, shown } from "../ops.ts";

interface Action {
	readonly id: string;
	readonly label: Localized;
}

/** A plugin's operations on its page (E2–E4); the move to a new address joins when it was installed under an old one. */
const CARD: Action = { id: "card", label: msgPanel.openCard };
const UPDATE: Action = { id: "update", label: msgPanel.update };
const UNINSTALL: Action = { id: "uninstall", label: msgPanel.uninstall };
const SWITCH: Action = { id: "switch", label: msgPanel.switchAddress };

export const PLUGIN_IDS: readonly string[] = [CARD.id, UPDATE.id, UNINSTALL.id, SWITCH.id];

export function pluginActions(entry: Entry | undefined): readonly Action[] {
	// Only a plugin that answered has a page to carry the row; one that is merely listed installs from home.
	if (entry?.kind !== "plugin" || entry.source === undefined || entry.table === undefined) return [];
	return entry.legacySource === undefined ? [CARD, UPDATE, UNINSTALL] : [CARD, UPDATE, UNINSTALL, SWITCH];
}

/** Why a plugin's operations are unavailable: it speaks another protocol, or a project declares it. */
export function pluginLocked(entry: Entry): Localized | undefined {
	if (entry.protocol !== undefined && entry.protocol !== PROTOCOL_VERSION) {
		return entry.protocol < PROTOCOL_VERSION ? msgPanel.upgradePlugin : msgPanel.upgradeCael;
	}
	return entry.installed === "project" ? msgPanel.projectPlugin : undefined;
}

/** A row Enter installs: a plugin with a known address that is neither installed nor answering. */
export const installable = (entry: Entry | undefined): boolean =>
	entry?.kind === "plugin" && entry.source !== undefined && entry.installed === "no" && entry.table === undefined;

/** Enter on a not-installed plugin: the exact command, then the confirmation (N5). */
export function confirmInstall(model: Model, entry: Entry): Model {
	const source = entry.source;
	if (source === undefined) return model;
	return ask(model, msgPanel.confirmInstall(shortSource(source)), [["install", source]]);
}

/** One operation, spelled out before it runs, then run on confirmation. */
function ask(model: Model, question: Localized, steps: readonly (readonly [PluginOp, string])[]): Model {
	const commands = steps.map(([op, source]) => opCommand(model.binary, op, source));
	return {
		...model,
		mode: {
			kind: "confirm",
			lines: [question, ...commands.map((command) => localized(shown(command), shown(command)))],
			yes: steps.map(([op, source]) => operation(op, source)),
		},
	};
}

/** The task of one operation: busy, run, report, and after a change offer the reload (B17, B19). */
export function operation(op: PluginOp, source: string): Task {
	return async (port) => {
		const name = shortSource(source);
		port.patch((m) => ({ ...m, working: true, hint: { kind: "busy", text: msgPanel.running(`${op} ${name}`) } }));
		const result = await port.run(op, source);
		port.patch((m) => ({
			...m,
			working: false,
			hint: { kind: result.outcome === "failed" ? "fail" : "ok", text: outcomeText(op, name, result, source) },
		}));
		// Installing, updating or removing needs a reload before pi sees it; an up-to-date or a failure does not.
		if (result.outcome === "installed" || result.outcome === "updated" || result.outcome === "removed") {
			port.patch((m) => confirmReload(m));
		}
	};
}

function outcomeText(op: PluginOp, name: string, result: OpResult, source: string): Localized {
	switch (result.outcome) {
		case "installed":
			return msgPanel.installed(name);
		case "updated":
			return msgPanel.updated(name);
		case "up-to-date":
			return msgPanel.upToDate(name);
		case "removed":
			return msgPanel.removed(name);
		case "cancelled":
			return msgPanel.opCancelled;
		default:
			// Spelled with the whole address: pi reads a bare word as a local path, so the short name would not run.
			return msgPanel.opFailed(result.detail ?? "", shown(opCommand({ command: "pi", args: [] }, op, source)));
	}
}

/** The plugin's operations from its action row: the card opens at once, every other one asks first. */
export function pluginAction(model: Model, entry: Entry, action: string): Result {
	const source = entry.source ?? "";
	const legacy = entry.legacySource;
	const name = shortSource(source);
	switch (action) {
		case CARD.id:
			// The card is another overlay: the panel closes first, then the plugin shows it (B21).
			return { model, tasks: [(port) => port.openCard(entry.id)] };
		case UPDATE.id:
			return { model: ask(model, msgPanel.confirmUpdate(name), [["update", source]]), tasks: [] };
		case UNINSTALL.id:
			return { model: ask(model, msgPanel.confirmUninstall(name), [["remove", source]]), tasks: [] };
		default:
			return legacy === undefined
				? { model, tasks: [] }
				: {
						model: ask(model, msgPanel.confirmSwitch(shortSource(legacy), name), [
							["remove", legacy],
							["install", source],
						]),
						tasks: [],
					};
	}
}
