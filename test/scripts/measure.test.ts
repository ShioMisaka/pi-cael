import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

test("measure: the render benchmark reports every cell", () => {
	const result = spawnSync(process.execPath, ["scripts/measure.mjs", "--render-only"], { encoding: "utf8" });
	assert.equal(result.status, 0, result.stderr);
	const rows = result.stdout.split("\n").filter((line) => line.startsWith("| render "));
	assert.equal(rows.length, 12);
	for (const row of rows) assert.match(row, /\| \d+(\.\d+)? ms \| \d+(\.\d+)? ms \|$/);
	assert.ok(rows.some((row) => row.includes("home, 40 columns, en")));
	assert.ok(rows.some((row) => row.includes("settings, 120 columns, zh")));
});
