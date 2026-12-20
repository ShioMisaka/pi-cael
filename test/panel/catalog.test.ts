import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { serializeTable, tableProblems } from "../../src/core/index.ts";
import { CATALOG, STATUS_BAR_LEGACY_SOURCE, STATUS_BAR_SOURCE, STATUS_BAR_TABLE_DATA } from "../../src/panel/index.ts";

test("catalog: the status bar table in the catalog matches section I of the requirements", () => {
	assert.deepEqual(
		STATUS_BAR_TABLE_DATA.settings.map((def) => [def.key, def.type, def.default]),
		[
			["enabled", "boolean", true],
			["icons", "enum", "nerd"],
			["style", "enum", "blocks"],
			["context.warn", "integer", 50],
			["context.danger", "integer", 80],
			["context.barWidth", "integer", 10],
			["cache.good", "integer", 80],
			["cache.ok", "integer", 50],
			["tools.maxGroups", "integer", 4],
			["tps.enabled", "boolean", true],
			["tps.sparkline", "integer", 12],
			["tps.stats", "enum", "both"],
		],
	);
	// Percentages step by 5; every other integer steps by 1.
	for (const def of STATUS_BAR_TABLE_DATA.settings) {
		if (def.type !== "integer") continue;
		const percent = ["context.warn", "context.danger", "cache.good", "cache.ok"].includes(def.key);
		assert.equal(def.range?.step, percent ? 5 : 1, def.key);
	}
	assert.deepEqual(tableProblems(STATUS_BAR_TABLE_DATA), []);
	assert.equal(STATUS_BAR_TABLE_DATA.constraints.length, 2);
});

test("catalog: the catalog lists the status bar under its new address with the old one as an alias", () => {
	assert.deepEqual(
		CATALOG.map((item) => [item.id, item.source, item.aliases, item.protocol]),
		[["statusBar", STATUS_BAR_SOURCE, [STATUS_BAR_LEGACY_SOURCE], 1]],
	);
});

test("catalog: the catalog's copy equals the plugin's own table when the clone is at hand", async (t) => {
	const clone = "/home/shioarch/workspace/pi-cael-status-bar/src/status-bar/settings.ts";
	if (!existsSync(clone)) {
		t.skip("the plugin clone is not on this machine");
		return;
	}
	const mod = (await import(clone)) as { STATUS_BAR_TABLE: unknown };
	assert.deepEqual(serializeTable(STATUS_BAR_TABLE_DATA), serializeTable(mod.STATUS_BAR_TABLE as never));
});
