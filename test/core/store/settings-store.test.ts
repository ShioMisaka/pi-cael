import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type TestContext, test } from "node:test";
import { openSettingsStore } from "../../../src/core/store/settings-store.ts";

const ROOT = resolve(import.meta.dirname, "../../..");
const PEER = join(ROOT, "test", "support", "peer-lock.mjs");

function fixture(t: TestContext, initial?: object) {
	const dir = mkdtempSync(join(tmpdir(), "cael-store-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const paths = { user: join(dir, "settings.json"), project: join(dir, "project", ".pi", "settings.json") };
	if (initial) writeFileSync(paths.user, JSON.stringify(initial, null, 2));
	const open = (trusted = true) => openSettingsStore({ cwd: dir, trusted, paths });
	return { dir, paths, open, text: () => readFileSync(paths.user, "utf8") };
}

interface Peer {
	/** Resolves once the peer printed `locked`, so the lock is held and the hand-off may begin. */
	readonly locked: Promise<void>;
	/** Resolves once the peer exited cleanly, so its key is in the file and the lock is released. */
	readonly done: Promise<void>;
	readonly pid: number | undefined;
}

/** Spawns the peer-lock child: it takes the real proper-lockfile, prints `locked` once held, then adds its key and releases. */
function spawnPeer(file: string, holdMs: number, key: string): Peer {
	const child = spawn(process.execPath, [PEER, file, String(holdMs), key], { stdio: ["ignore", "pipe", "inherit"] });
	let output = "";
	let handOff: (() => void) | undefined;
	const locked = new Promise<void>((resolveLocked, rejectLocked) => {
		handOff = resolveLocked;
		child.stdout!.on("data", (chunk: Buffer) => {
			output += chunk.toString();
			if (output.includes("locked")) handOff?.();
		});
		child.on("exit", (code) => {
			if (!output.includes("locked")) rejectLocked(new Error(`the peer died before taking the lock (exit ${code})`));
		});
	});
	const done = new Promise<void>((resolveDone, rejectDone) => {
		child.on("exit", (code) =>
			code === 0 ? resolveDone() : rejectDone(new Error(`the peer exited with code ${code}`)),
		);
	});
	return { locked, done, pid: child.pid };
}

test("store: set writes only the target leaves and keeps every other key, in order, in pi's two-space format", async (t) => {
	const before = { theme: "dark", packages: ["npm:x"], cael: { other: { a: 1 } }, "z-last": true };
	const f = fixture(t, before);
	const result = await f.open().set("user", "enhance", { enabled: false, "context.turns": 5 });
	assert.deepEqual(result, { ok: true });
	const expected = { ...before, cael: { ...before.cael, enhance: { enabled: false, context: { turns: 5 } } } };
	assert.equal(f.text(), JSON.stringify(expected, null, 2));
});

test("store: refuses an unparsable file, a non-object root and a namespace that is not an object, naming the path", async (t) => {
	const f = fixture(t, {});
	writeFileSync(f.paths.user, "{ nope");
	const broken = await f.open().set("user", "enhance", { enabled: false });
	assert.equal(broken.ok || broken.reason, "invalid-json");
	assert.equal(broken.ok || broken.path, f.paths.user);
	assert.equal(typeof (broken.ok ? undefined : broken.detail), "string");
	writeFileSync(f.paths.user, "[1, 2]");
	const arrayRoot = await f.open().set("user", "enhance", { enabled: false });
	assert.equal(arrayRoot.ok || arrayRoot.reason, "not-an-object");
	writeFileSync(f.paths.user, JSON.stringify({ cael: { enhance: "oops" } }));
	const badNamespace = await f.open().set("user", "enhance", { enabled: false });
	assert.equal(badNamespace.ok || badNamespace.reason, "namespace-not-an-object");
	assert.equal(f.text(), JSON.stringify({ cael: { enhance: "oops" } })); // refused means untouched
});

test("store: set creates a missing file, namespace and intermediate objects", async (t) => {
	const f = fixture(t);
	const result = await f.open().set("user", "enhance", { enabled: true, "context.turns": 3 });
	assert.deepEqual(result, { ok: true });
	assert.equal(f.text(), JSON.stringify({ cael: { enhance: { enabled: true, context: { turns: 3 } } } }, null, 2));
	// Only the scope's own file appears; the other scope's file is not the store's to create.
	assert.equal(existsSync(f.paths.project), false);
});

test("store: set creates a missing project file for the project scope", async (t) => {
	const f = fixture(t);
	const result = await f.open().set("project", "alerts", { threshold: 2 });
	assert.deepEqual(result, { ok: true });
	assert.equal(readFileSync(f.paths.project, "utf8"), JSON.stringify({ cael: { alerts: { threshold: 2 } } }, null, 2));
	assert.equal(existsSync(f.paths.user), false);
});

test("store: clear deletes the leaves, prunes empty parents and leaves sibling namespaces alone", async (t) => {
	const f = fixture(t, {
		theme: "dark",
		cael: { enhance: { enabled: true, context: { turns: 5 } }, other: { keep: 1 } },
	});
	const result = await f.open().clear("user", "enhance", ["enabled", "context.turns"]);
	assert.deepEqual(result, { ok: true });
	// enhance is empty and pruned; the sibling namespace and theme keep their places.
	assert.equal(f.text(), JSON.stringify({ theme: "dark", cael: { other: { keep: 1 } } }, null, 2));
	// Clearing the last leaf prunes the whole cael subtree; the root itself stays.
	assert.deepEqual(await f.open().clear("user", "other", ["keep"]), { ok: true });
	assert.equal(f.text(), JSON.stringify({ theme: "dark" }, null, 2));
});

test("store: refuses a leaf whose parent is not an object and leaves the file byte-identical", async (t) => {
	const f = fixture(t, { cael: { enhance: { context: 5 } } });
	const before = f.text();
	const setResult = await f.open().set("user", "enhance", { "context.turns": 2 });
	assert.equal(setResult.ok || setResult.reason, "namespace-not-an-object");
	assert.equal(f.text(), before);
	// The same refusal for a clear: writing through a non-object parent would destroy it, so neither direction tries.
	const clearResult = await f.open().clear("user", "enhance", ["context.turns"]);
	assert.equal(clearResult.ok || clearResult.reason, "namespace-not-an-object");
	assert.equal(f.text(), before);
	assert.equal(setResult.ok || setResult.path, f.paths.user);
});

test("store: a project store opened untrusted never touches the project file", async (t) => {
	const f = fixture(t, { theme: "dark" });
	const store = f.open(false);
	assert.deepEqual(await store.set("project", "enhance", { enabled: false }), {
		ok: false,
		reason: "untrusted",
		path: f.paths.project,
	});
	assert.deepEqual(await store.clear("project", "enhance", ["enabled"]), {
		ok: false,
		reason: "untrusted",
		path: f.paths.project,
	});
	assert.deepEqual(store.read().project, { status: "untrusted" });
	assert.equal(existsSync(f.paths.project), false);
	// Untrusted concerns the project only: the user scope stays writable on the same store.
	assert.deepEqual(await store.set("user", "enhance", { enabled: false }), { ok: true });
});

test("store: set waits for a lock another process holds, then writes — both changes survive", async (t) => {
	const f = fixture(t, { theme: "dark" });
	const peer = spawnPeer(f.paths.user, 400, "peerKey");
	await peer.locked;
	const result = await f.open().set("user", "enhance", { enabled: true });
	assert.deepEqual(result, { ok: true });
	await peer.done;
	const written = JSON.parse(f.text()) as Record<string, unknown>;
	// The peer's key and Cael's leaves coexist: the store read inside the lock, after the peer released.
	assert.equal(written.theme, "dark");
	assert.equal(written.peerKey, String(peer.pid));
	assert.deepEqual(written.cael, { enhance: { enabled: true } });
});

test("store: a lock that never clears fails with lock-busy and leaves the file untouched", async (t) => {
	const f = fixture(t, { theme: "dark" });
	mkdirSync(`${f.paths.user}.lock`);
	const result = await openSettingsStore({
		cwd: f.dir,
		trusted: true,
		paths: f.paths,
		// The instant sleep compresses the retry loop; three tries keep the same give-up contract.
		io: { sleep: async () => {} },
		lock: { retries: 3 },
	}).set("user", "enhance", { enabled: true });
	assert.equal(result.ok || result.reason, "lock-busy");
	// The detail is the lock directory the write was waiting for.
	assert.equal(result.ok || result.detail, `${f.paths.user}.lock`);
	assert.equal(f.text(), JSON.stringify({ theme: "dark" }, null, 2));
	// A live lock is never reaped on give-up: it stays for its holder to release.
	assert.equal(existsSync(`${f.paths.user}.lock`), true);
});

test("store: a stale lock directory is removed", async (t) => {
	const f = fixture(t);
	mkdirSync(`${f.paths.user}.lock`);
	// Backdate the lock directory past pi's 10 s stale window, as a crashed holder leaves it.
	const abandoned = new Date(Date.now() - 60_000);
	utimesSync(`${f.paths.user}.lock`, abandoned, abandoned);
	const result = await f.open().set("user", "enhance", { enabled: true });
	assert.deepEqual(result, { ok: true });
	// The stale lock was removed for the takeover and released again after the write.
	assert.equal(existsSync(`${f.paths.user}.lock`), false);
	assert.equal(f.text(), JSON.stringify({ cael: { enhance: { enabled: true } } }, null, 2));
});

test("store: set reports verify-mismatch when the file did not change the way it wrote it", async (t) => {
	const f = fixture(t, { theme: "dark" });
	const original = f.text();
	const result = await openSettingsStore({
		cwd: f.dir,
		trusted: true,
		paths: f.paths,
		// Whatever the store hands over, this disk hands the old text back: the rename lands, the change does not.
		io: { writeFile: (path) => writeFileSync(path, original, "utf-8") },
	}).set("user", "enhance", { enabled: false });
	assert.equal(result.ok || result.reason, "verify-mismatch");
	assert.equal(result.ok || result.path, f.paths.user);
	// The detail names the intended leaves, so a human can see exactly what was lost.
	assert.equal(result.ok || result.detail, JSON.stringify({ "cael.enhance.enabled": false }));
	assert.equal(f.text(), original);
});

test("store: a scope directory that cannot be created fails with io-error", async (t) => {
	const f = fixture(t);
	// A regular file where the project's config directory should be makes every mkdir fail with ENOTDIR,
	// which is the same class of disk failure as a refused lock and must come back as a WriteResult too.
	writeFileSync(join(f.dir, "file"), "in the way", "utf-8");
	const blocked = { ...f.paths, project: join(f.dir, "file", ".pi", "settings.json") };
	const result = await openSettingsStore({ cwd: f.dir, trusted: true, paths: blocked }).set("project", "enhance", {
		enabled: false,
	});
	if (result.ok) assert.fail("the write must fail with io-error");
	assert.equal(result.reason, "io-error");
	assert.equal(result.path, blocked.project);
	assert.match(result.detail ?? "", /ENOTDIR/);
});

test("store: set and clear with nothing to change write nothing at all", async (t) => {
	const f = fixture(t, { theme: "dark", cael: { enhance: { enabled: true } } });
	const before = f.text();
	const store = openSettingsStore({
		cwd: f.dir,
		trusted: true,
		paths: f.paths,
		// Any write attempt at all explodes, so the green results prove the store never touched the file.
		io: {
			writeFile: () => {
				throw new Error("the store wrote even though nothing changed");
			},
		},
	});
	assert.deepEqual(await store.set("user", "enhance", { enabled: true }), { ok: true });
	assert.deepEqual(await store.clear("user", "enhance", ["absent", "gone.deeper"]), { ok: true });
	assert.deepEqual(await store.set("user", "enhance", {}), { ok: true });
	assert.equal(f.text(), before);
});
