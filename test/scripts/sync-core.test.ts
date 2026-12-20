import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";

type Manifest = { coreVersion: string; files: { path: string; sha256: string }[] };

const run = (args: string[]) => spawnSync(process.execPath, ["scripts/sync-core.mjs", ...args], { encoding: "utf8" });

const SOURCE = fileURLToPath(new URL("../support/core-fixture/", import.meta.url));

const freshTarget = (t: TestContext) => {
	const target = mkdtempSync(join(tmpdir(), "cael-sync-"));
	t.after(() => rmSync(target, { recursive: true, force: true }));
	return target;
};

// Hashes are taken over text with \r\n normalised to \n, exactly like the script: a Windows checkout with `core.autocrlf=true` must still verify.
const sha256 = (file: string) =>
	createHash("sha256").update(readFileSync(file, "utf8").replace(/\r\n/g, "\n")).digest("hex");

test("sync-core: copies the tree, writes a manifest whose hashes match, and --check passes", (t) => {
	const target = freshTarget(t);
	assert.equal(run(["--source", SOURCE, "--target", target]).status, 0);
	for (const rel of ["a.ts", "settings/b.ts", "version.ts"])
		assert.ok(existsSync(join(target, "src", "core", rel)), rel);
	const manifest = JSON.parse(readFileSync(join(target, "src", "core", "sync-manifest.json"), "utf8")) as Manifest;
	assert.equal(manifest.files.length, 3);
	for (const f of manifest.files) assert.equal(sha256(join(target, "src", "core", f.path)), f.sha256, f.path);
	assert.equal(run(["--source", SOURCE, "--target", target, "--check"]).status, 0);
});

test("sync-core: --check fails naming a file that was edited in the copy, and one that changed in the source", (t) => {
	const target = freshTarget(t);
	assert.equal(run(["--source", SOURCE, "--target", target]).status, 0);

	const copy = join(target, "src", "core", "a.ts");
	writeFileSync(copy, `${readFileSync(copy, "utf8")}// hand-edited in the copy\n`);
	const edited = run(["--source", SOURCE, "--target", target, "--check"]);
	assert.equal(edited.status, 1);
	assert.ok(edited.stdout.includes("a.ts: differs from source"), edited.stdout);

	const origin = join(SOURCE, "settings", "b.ts");
	const original = readFileSync(origin, "utf8");
	t.after(() => writeFileSync(origin, original));
	writeFileSync(origin, `${original}// changed in the source\n`);
	const changed = run(["--source", SOURCE, "--target", target, "--check"]);
	assert.equal(changed.status, 1);
	assert.ok(changed.stdout.includes("settings/b.ts: differs from source"), changed.stdout);
});

test("sync-core: a file checked out with CRLF still matches its manifest hash", (t) => {
	const target = freshTarget(t);
	assert.equal(run(["--source", SOURCE, "--target", target]).status, 0);
	const copy = join(target, "src", "core", "a.ts");
	writeFileSync(copy, readFileSync(copy, "utf8").replaceAll("\n", "\r\n"));
	const manifest = JSON.parse(readFileSync(join(target, "src", "core", "sync-manifest.json"), "utf8")) as Manifest;
	const entry = manifest.files.find((f) => f.path === "a.ts");
	assert.ok(entry, "a.ts is in the manifest");
	assert.equal(sha256(copy), entry.sha256);
	assert.equal(run(["--source", SOURCE, "--target", target, "--check"]).status, 0);
});
