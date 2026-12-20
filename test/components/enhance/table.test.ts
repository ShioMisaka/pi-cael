import assert from "node:assert/strict";
import { test } from "node:test";
import { ENHANCE_TABLE } from "../../../src/components/enhance/index.ts";
import { THINKING_LEVELS, tableProblems } from "../../../src/core/index.ts";

test("table: enhance matches section I of the requirements", () => {
	assert.deepEqual(
		ENHANCE_TABLE.settings.map((d) => [
			d.key,
			d.type,
			d.default,
			d.range ?? d.options ?? null,
			d.legacy ?? [],
			d.requiresReload ?? false,
		]),
		[
			["enabled", "boolean", true, null, ["enhance.enabled"], true],
			["model", "string", "", null, ["enhance.model"], false],
			[
				"thinking",
				"enum",
				"lowest",
				["lowest", "off", "minimal", "low", "medium", "high", "xhigh", "max"],
				["enhance.thinking"],
				false,
			],
			["context.enabled", "boolean", true, null, ["enhance.context.enabled"], false],
			["context.turns", "integer", 3, { min: 1, max: 10, step: 1 }, ["enhance.context.turns"], false],
			[
				"context.maxChars",
				"integer",
				8000,
				{ min: 1000, max: 20000, step: 500 },
				["enhance.context.maxChars"],
				false,
			],
			["systemPrompt", "text", "", null, ["enhance.systemPrompt"], false],
			["promptFile", "string", "", null, ["enhance.promptFile"], false],
		],
	);
	assert.deepEqual(
		ENHANCE_TABLE.settings.filter((d) => d.requiresReload).map((d) => d.key),
		["enabled"],
	); // B10's list
	assert.equal(ENHANCE_TABLE.id, "enhance");
	assert.deepEqual(ENHANCE_TABLE.constraints, []);
	assert.deepEqual(tableProblems(ENHANCE_TABLE), []);
	// The options ride on pi's own level list, so a level pi gains shows up here instead of drifting.
	assert.deepEqual(ENHANCE_TABLE.settings.find((d) => d.key === "thinking")?.options, ["lowest", ...THINKING_LEVELS]);
});
