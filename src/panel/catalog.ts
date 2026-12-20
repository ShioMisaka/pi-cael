import { type Localized, localized, PROTOCOL_VERSION } from "../core/index.ts";

/** Where the status bar plugin lives now, and where it lived before Cael split it out; both stay valid addresses. */
export const STATUS_BAR_SOURCE = "git:github.com/ShioMisaka/pi-cael-status-bar";
export const STATUS_BAR_LEGACY_SOURCE = "git:github.com/ShioMisaka/pi-prism-status-bar";

/** One plugin the panel knows about before it ever answers: the catalog lists it even when it is not installed. */
export interface CatalogEntry {
	readonly id: string;
	readonly title: Localized;
	readonly source: string;
	/** Older addresses the plugin was published under; an install found under one counts as installed. */
	readonly aliases: readonly string[];
	readonly protocol: number;
	readonly commands?: readonly { name: string; description: string }[];
}

/** The static catalog of the first version: the status bar, under its new address with the old one as an alias. */
export const CATALOG: readonly CatalogEntry[] = [
	{
		id: "statusBar",
		title: localized("Status bar", "状态栏"),
		source: STATUS_BAR_SOURCE,
		aliases: [STATUS_BAR_LEGACY_SOURCE],
		protocol: PROTOCOL_VERSION,
		commands: [{ name: "cael:status-bar", description: "Status bar: open the card, or on | off | reload | migrate" }],
	},
];

/** The plugin's own declaration table, copied verbatim; the README and the JSON Schema list its rows. */
export { STATUS_BAR_TABLE as STATUS_BAR_TABLE_DATA } from "./status-bar-table.ts";
