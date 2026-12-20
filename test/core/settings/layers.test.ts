import assert from "node:assert/strict";
import { test } from "node:test";
import { type FileState, mergedLayers, scopeLayers } from "../../../src/core/index.ts";
import { files, ok } from "../../support/files.ts";
import { LEGACY_ELSEWHERE, SAMPLE } from "../../support/tables.ts";

test("scopeLayers: Project precedes User, new keys precede legacy, and an untrusted or missing project file adds no layer", () => {
	const both = files(
		ok({ cael: { sample: { a: 1 } }, piPrism: { sample: { b: 2 } } }),
		ok({ cael: { sample: { c: 3 } }, piPrism: { sample: { d: 4 } } }),
	);
	const found = scopeLayers(SAMPLE, both);
	assert.deepEqual(found.issues, []);
	assert.deepEqual(
		found.layers.map((l) => [l.scope, l.legacy]),
		[
			["project", false],
			["user", false],
			["project", true],
			["user", true],
		],
	);
	assert.deepEqual(
		found.layers.map((l) => l.root),
		[
			{ c: 3 },
			{ a: 1 },
			// A legacy layer's root is the scope's whole piPrism object, not piPrism.<id>'s content.
			{ sample: { d: 4 } },
			{ sample: { b: 2 } },
		],
	);

	// An untrusted project file adds no layer and no issue.
	const untrusted = scopeLayers(SAMPLE, files(ok({ cael: { sample: { a: 1 } } }), { status: "untrusted" }));
	assert.deepEqual(
		untrusted.layers.map((l) => [l.scope, l.legacy]),
		[["user", false]],
	);
	assert.deepEqual(untrusted.issues, []);
	// So does a missing one.
	const missing = scopeLayers(SAMPLE, files(ok({ cael: { sample: { a: 1 } } })));
	assert.deepEqual(
		missing.layers.map((l) => [l.scope, l.legacy]),
		[["user", false]],
	);
	assert.deepEqual(missing.issues, []);
});

test("scopeLayers: a namespace or legacy root that is not an object drops that layer and reports one issue", () => {
	// The `cael.sample` namespace is a number: the new layer is dropped, the legacy one survives.
	const namespace = scopeLayers(SAMPLE, files(ok({ cael: { sample: 7 }, piPrism: { sample: { v: 1 } } })));
	assert.equal(namespace.layers.length, 1);
	assert.equal(namespace.layers[0]!.legacy, true);
	assert.equal(namespace.issues.length, 1);
	assert.equal(namespace.issues[0]!.key, "");
	assert.match(namespace.issues[0]!.message.en ?? "", /cael\.sample/);

	// The whole `piPrism` root is a number: the legacy layer is dropped for it.
	const legacyRoot = scopeLayers(SAMPLE, files(ok({ cael: { sample: { v: 1 } }, piPrism: 5 })));
	assert.equal(legacyRoot.layers.length, 1);
	assert.equal(legacyRoot.layers[0]!.legacy, false);
	assert.equal(legacyRoot.issues.length, 1);
	assert.match(legacyRoot.issues[0]!.message.en ?? "", /piPrism/);
});

test("scopeLayers: a legacy layer's root is the whole piPrism object, whatever the table's id", () => {
	const piPrism = { enabled: false, context: { warn: 77 }, sample: { ctx: { turns: 5 } } };
	// The status-bar table has no `piPrism.statusBar` namespace at all, yet its legacy keys are found.
	const elsewhere = scopeLayers(LEGACY_ELSEWHERE, files(ok({ piPrism })));
	assert.deepEqual(
		elsewhere.layers.map((l) => [l.scope, l.legacy]),
		[["user", true]],
	);
	assert.deepEqual(elsewhere.layers[0]!.root, piPrism);
	// The sample table reads the very same root, though its id happens to match the legacy name.
	const sample = scopeLayers(SAMPLE, files(ok({ piPrism })));
	assert.deepEqual(
		sample.layers.map((l) => [l.scope, l.legacy]),
		[["user", true]],
	);
	assert.deepEqual(sample.layers[0]!.root, piPrism);
});

test("scopeLayers: a piPrism root that is not an object is one issue naming piPrism and no legacy layer", () => {
	const found = scopeLayers(LEGACY_ELSEWHERE, files(ok({ cael: { statusBar: { enabled: true } }, piPrism: 5 })));
	// The new layer survives; only the legacy pass is dropped.
	assert.deepEqual(
		found.layers.map((l) => [l.scope, l.legacy]),
		[["user", false]],
	);
	assert.equal(found.issues.length, 1);
	assert.equal(found.issues[0]!.key, "");
	assert.match(found.issues[0]!.message.en ?? "", /piPrism/);
	assert.match(found.issues[0]!.message.zh ?? "", /piPrism/);
});

test("scopeLayers: an unparsable file is one issue naming the file", () => {
	const broken: FileState = { status: "invalid", reason: "syntax", error: "Unexpected token" };
	const found = scopeLayers(SAMPLE, files(broken));
	assert.deepEqual(found.layers, []);
	assert.equal(found.issues.length, 1);
	assert.equal(found.issues[0]!.key, "");
	assert.equal(found.issues[0]!.scope, "user");
	assert.match(found.issues[0]!.message.en ?? "", /settings\.json/);
});

test("mergedLayers: pi's merged settings form one User layer per root, new keys first", () => {
	const piPrism = { enabled: false, context: { warn: 77 } };
	const layers = mergedLayers(LEGACY_ELSEWHERE, { cael: { statusBar: { a: 1 } }, piPrism });
	assert.equal(layers.length, 2);
	assert.deepEqual(
		layers.map((l) => [l.scope, l.legacy]),
		[
			["user", false],
			["user", true],
		],
	);
	// The new layer is the table's namespace; the legacy layer is the whole piPrism object.
	assert.deepEqual(
		layers.map((l) => l.root),
		[{ a: 1 }, piPrism],
	);
	// A missing or non-object root is simply skipped.
	assert.deepEqual(
		mergedLayers(LEGACY_ELSEWHERE, { piPrism }).map((l) => l.legacy),
		[true],
	);
	assert.deepEqual(
		mergedLayers(LEGACY_ELSEWHERE, { cael: { statusBar: { a: 1 } }, piPrism: 5 }).map((l) => l.legacy),
		[false],
	);
	assert.deepEqual(mergedLayers(LEGACY_ELSEWHERE, {}), []);
});
