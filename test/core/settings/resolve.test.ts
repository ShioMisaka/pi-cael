import assert from "node:assert/strict";
import { test } from "node:test";
import { type JsonObject, resolveTable, type Scope, type SettingLayer, scopeLayers } from "../../../src/core/index.ts";
import { files, ok } from "../../support/files.ts";
import { LEGACY_ELSEWHERE, SAMPLE } from "../../support/tables.ts";

const layer = (scope: Scope, root: JsonObject, legacy = false): SettingLayer => ({ scope, legacy, root });
const one = (root: JsonObject, layers: SettingLayer[] = [layer("user", root)]) => resolveTable(SAMPLE, layers);

test("resolve: with nothing set every value is its default and every origin is default", () => {
	const r = resolveTable(SAMPLE, []);
	assert.equal(r.values.volume, 100);
	assert.deepEqual(r.origins.volume, { kind: "default" });
	assert.deepEqual(r.modified, []);
	assert.deepEqual(r.issues, []);
});

test("resolve: an invalid value counts as unset — the next layer wins and one issue names the scope", () => {
	const r = resolveTable(SAMPLE, [layer("project", { volume: 120 }), layer("user", { volume: 60 })]);
	assert.equal(r.values.volume, 60);
	assert.deepEqual(r.origins.volume, { kind: "set", scope: "user", legacy: false });
	assert.equal(r.issues.length, 1);
	assert.equal(r.issues[0]!.key, "volume");
	assert.equal(r.issues[0]!.scope, "project");
});

test("resolve: a new key in User beats a legacy key in Project", () => {
	const r = resolveTable(SAMPLE, [
		layer("project", { sample: { ctx: { turns: 9 } } }, true),
		layer("user", { sample: { ctx: { turns: 4 } } }),
	]);
	assert.equal(r.values.ctx.turns, 4);
	assert.deepEqual(r.origins["ctx.turns"], { kind: "set", scope: "user", legacy: false });
});

test("resolve: a violated pair constraint sends both values to the defaults and reports both keys", () => {
	const r = one({ low: 90, high: 20 });
	assert.equal(r.values.low, 50);
	assert.equal(r.values.high, 80);
	assert.deepEqual(
		r.issues.map((i) => i.key),
		["low", "high"],
	);
});

test("resolve: the Project scope wins over User and the origin names the scope", () => {
	const r = resolveTable(SAMPLE, [layer("project", { volume: 70 }), layer("user", { volume: 60 })]);
	assert.equal(r.values.volume, 70);
	assert.deepEqual(r.origins.volume, { kind: "set", scope: "project", legacy: false });
});

test("resolve: a legacy key is read only when no scope sets the new key, and the origin is flagged legacy", () => {
	// A new key in Project shadows a legacy key, even in the same scope.
	const shadowed = resolveTable(SAMPLE, [
		layer("project", { ctx: { turns: 6 } }),
		layer("project", { sample: { ctx: { turns: 7 } } }, true),
	]);
	assert.equal(shadowed.values.ctx.turns, 6);
	assert.deepEqual(shadowed.origins["ctx.turns"], { kind: "set", scope: "project", legacy: false });
	assert.deepEqual(shadowed.issues, []);
	// With no scope setting the new key, the legacy key speaks and the origin says so.
	const legacy = resolveTable(SAMPLE, [layer("user", { sample: { ctx: { turns: 5 } } }, true)]);
	assert.equal(legacy.values.ctx.turns, 5);
	assert.deepEqual(legacy.origins["ctx.turns"], { kind: "set", scope: "user", legacy: true });
});

test("resolve: an invalid value in every layer leaves the default and reports each layer", () => {
	const r = resolveTable(SAMPLE, [layer("project", { volume: 120 }), layer("user", { volume: -1 })]);
	assert.equal(r.values.volume, 100);
	assert.deepEqual(r.origins.volume, { kind: "default" });
	assert.deepEqual(
		r.issues.map((i) => i.scope),
		["project", "user"],
	);
	assert.deepEqual(
		r.issues.map((i) => i.key),
		["volume", "volume"],
	);
	assert.deepEqual(r.modified, []);
});

test("resolve: a userOnly setting never reads the Project scope", () => {
	const project = layer("project", { flag: true });
	const ignored = resolveTable(SAMPLE, [project]);
	assert.equal(ignored.values.flag, false);
	assert.deepEqual(ignored.origins.flag, { kind: "default" });
	assert.deepEqual(ignored.issues, []);
	// The Project scope is skipped even when User stays silent, but User itself is read.
	const both = resolveTable(SAMPLE, [project, layer("user", { flag: true })]);
	assert.equal(both.values.flag, true);
	assert.deepEqual(both.origins.flag, { kind: "set", scope: "user", legacy: false });
});

test("resolve: modified lists exactly the values that differ from their default, whatever scope set them", () => {
	const r = resolveTable(SAMPLE, [layer("project", { volume: 100, enabled: false, ctx: { turns: 5 } })]);
	assert.deepEqual(r.modified, ["enabled", "ctx.turns"]);
	// A leaf written as its default is not modified, yet its origin is set.
	assert.deepEqual(r.origins.volume, { kind: "set", scope: "project", legacy: false });
});

test("resolve: a legacy key under piPrism is read for a table whose id differs from the legacy name", () => {
	// End to end through the only real producer: the status-bar table's legacy keys sit directly under piPrism,
	// though its id is `statusBar`, so the legacy layer's root must be the whole piPrism object.
	const { layers } = scopeLayers(LEGACY_ELSEWHERE, files(ok({ piPrism: { enabled: false, context: { warn: 77 } } })));
	const r = resolveTable(LEGACY_ELSEWHERE, layers);
	assert.equal(r.values.enabled, false);
	assert.equal(r.values.context.warn, 77);
	assert.deepEqual(r.origins.enabled, { kind: "set", scope: "user", legacy: true });
	assert.deepEqual(r.origins["context.warn"], { kind: "set", scope: "user", legacy: true });
});
