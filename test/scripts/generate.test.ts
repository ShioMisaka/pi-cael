import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const run = (args: readonly string[]) =>
	spawnSync(process.execPath, ["scripts/generate.mjs", ...args], { encoding: "utf8" });

interface Node {
	$id?: string;
	type?: string;
	properties?: Record<string, Node>;
	minimum?: number;
	maximum?: number;
	enum?: string[];
	additionalProperties?: unknown;
}

const schema = JSON.parse(readFileSync("schemas/settings.schema.json", "utf8")) as { allOf: [Node, Node] };

/** The node at a path under `cael`, or undefined where the schema has none. */
const node = (...path: string[]): Node | undefined =>
	path.reduce<Node | undefined>((at, key) => at?.properties?.[key], schema.allOf[1].properties?.cael);

/** Every leaf key under `cael`, dotted, walking the nested objects. */
const leafKeys = (at: Node | undefined, prefix: string): string[] =>
	Object.entries(at?.properties ?? {}).flatMap(([key, child]) =>
		child.properties === undefined ? [`${prefix}${key}`] : leafKeys(child, `${prefix}${key}.`),
	);

test("generate: the README tables and the schema are up to date", () => {
	const result = run(["--check"]);
	assert.equal(result.status, 0, result.stdout);
});

test("generate: the schema lists every setting of every table under its namespace and wraps pi's own schema", () => {
	assert.equal(schema.allOf[0].$id, "https://pi.dev/schemas/settings.schema.json");
	assert.equal(node("enhance", "enabled")?.type, "boolean");
	assert.deepEqual(node("enhance", "context"), {
		type: "object",
		properties: {
			enabled: { type: "boolean" },
			turns: { type: "integer", minimum: 1, maximum: 10 },
			maxChars: { type: "integer", minimum: 1000, maximum: 20000 },
		},
	});
	assert.deepEqual(node("enhance", "thinking"), {
		type: "string",
		enum: ["lowest", "off", "minimal", "low", "medium", "high", "xhigh", "max"],
	});
	assert.deepEqual(node("display", "icons"), { type: "string", enum: ["nerd", "ascii"] });
	assert.deepEqual(node("statusBar", "tps"), {
		type: "object",
		properties: {
			enabled: { type: "boolean" },
			sparkline: { type: "integer", minimum: 0, maximum: 24 },
			stats: { type: "string", enum: ["both", "mu", "p95", "none"] },
		},
	});
	assert.deepEqual(node("panel", "language"), { type: "string", enum: ["en", "zh"] });
	// Unknown keys stay allowed everywhere, as the runtime allows them.
	assert.equal(schema.allOf[1].additionalProperties, undefined);
	assert.equal(node("enhance")?.additionalProperties, undefined);
});

test("generate: the README tables name every setting of every table in both languages", () => {
	const en = readFileSync("README.md", "utf8");
	const zh = readFileSync("README_zh.md", "utf8");
	const keys = Object.entries(node()?.properties ?? {}).flatMap(([id, space]) => leafKeys(space, `cael.${id}.`));
	assert.equal(keys.length, 30);
	for (const key of keys) {
		assert.ok(en.includes(`\`${key}\``), `README.md lacks ${key}`);
		assert.ok(zh.includes(`\`${key}\``), `README_zh.md lacks ${key}`);
	}
	assert.match(en, /piPrism\.enhance\.enabled/);
	assert.match(zh, /piPrism\.enhance\.enabled/);
});

test("generate: a drifted table fails the check", () => {
	const dir = mkdtempSync(join(tmpdir(), "cael-gen-"));
	try {
		copyFileSync("README.md", join(dir, "README.md"));
		copyFileSync("README_zh.md", join(dir, "README_zh.md"));
		assert.equal(run(["--out", dir]).status, 0);
		assert.equal(run(["--check", "--out", dir]).status, 0);
		const file = join(dir, "schemas/settings.schema.json");
		writeFileSync(file, `${readFileSync(file, "utf8")} `);
		assert.equal(run(["--check", "--out", dir]).status, 1);
		assert.equal(run(["--out", dir]).status, 0);
		assert.equal(run(["--check", "--out", dir]).status, 0);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
