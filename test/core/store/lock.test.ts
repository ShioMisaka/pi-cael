import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmdirSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type TestContext, test } from "node:test";
import { LockBusyError, withFileLock } from "../../../src/core/store/lock.ts";

const ROOT = resolve(import.meta.dirname, "../../..");
const PEER = join(ROOT, "test", "support", "peer-lock.mjs");

/** The settings file under test and the lock directory pi's protocol would place next to it, in a temp dir. */
function lockFixture(t: TestContext) {
	const dir = mkdtempSync(join(tmpdir(), "cael-lock-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const file = join(dir, "settings.json");
	return { file, lockDir: `${file}.lock` };
}

interface Peer {
	/** Resolves once the peer printed `ready`, so it is up but has not attempted the lock yet. */
	readonly ready: Promise<void>;
	/** Resolves once the peer printed `locked`, so the lock is held and the hand-off may begin. */
	readonly locked: Promise<void>;
	/** Resolves once the peer exited cleanly, so its key is in the file and the lock is released. */
	readonly done: Promise<void>;
	readonly pid: number | undefined;
}

/** Spawns the peer-lock child: it prints `ready`, pauses before its first attempt, then takes the real proper-lockfile, prints `locked` once held, adds its key and releases. */
function spawnPeer(file: string, holdMs: number, key: string): Peer {
	const child = spawn(process.execPath, [PEER, file, String(holdMs), key], { stdio: ["ignore", "pipe", "inherit"] });
	let output = "";
	let readyHandOff: (() => void) | undefined;
	let lockedHandOff: (() => void) | undefined;
	const ready = new Promise<void>((resolveReady) => {
		readyHandOff = resolveReady;
	});
	const locked = new Promise<void>((resolveLocked, rejectLocked) => {
		lockedHandOff = resolveLocked;
		child.stdout!.on("data", (chunk: Buffer) => {
			output += chunk.toString();
			if (output.includes("ready")) readyHandOff?.();
			if (output.includes("locked")) lockedHandOff?.();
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
	return { ready, locked, done, pid: child.pid };
}

/** Adds one key to a JSON file the way a peer writer would: read what is there, append, write back. */
function addKey(file: string, key: string, value: string): void {
	let root: Record<string, unknown> = {};
	try {
		root = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
	} catch {
		// A missing file is the first-run state for this writer too; the new key starts the object.
	}
	root[key] = value;
	writeFileSync(file, JSON.stringify(root, null, 2));
}

test("withFileLock: creates <file>.lock, holds it for the critical section and removes it after", async (t) => {
	const f = lockFixture(t);
	let inside = false;
	const value = await withFileLock(f.file, () => {
		// The lock directory exists while the critical section runs — that is the whole protocol.
		inside = existsSync(f.lockDir);
		return 7;
	});
	assert.equal(value, 7);
	assert.equal(inside, true);
	assert.equal(existsSync(f.lockDir), false);
});

test("withFileLock: a second acquisition waits until the first releases", async (t) => {
	const f = lockFixture(t);
	// A fresh stub lock puts the second acquisition into the retry loop before the first exists, so the
	// order and the elapsed time measure genuine waiting, not two back-to-back uncontended sections.
	mkdirSync(f.lockDir);
	const order: string[] = [];
	const hold = new Int32Array(new SharedArrayBuffer(4));
	const start = Date.now();
	// The instant sleep keeps the parked acquisition in its retry loop at microtask speed.
	const waiting = withFileLock(
		f.file,
		() => {
			order.push("second");
		},
		{ io: { sleep: async () => {} } },
	);
	// Synchronous code outruns the parked acquisition's microtasks, so removing the stub and starting
	// the holder hands the lock to the holder deterministically; the parked one waits out its hold.
	rmdirSync(f.lockDir);
	const holder = withFileLock(f.file, () => {
		const slept = Atomics.wait(hold, 0, 0, 120);
		assert.notEqual(slept, "not-equal");
		order.push("first");
	});
	await Promise.all([holder, waiting]);
	// The strict order and the elapsed hold prove the second waited instead of barging in.
	assert.deepEqual(order, ["first", "second"]);
	assert.ok(Date.now() - start >= 100);
});

test("withFileLock: a lock directory older than the stale window is removed and taken", async (t) => {
	const f = lockFixture(t);
	mkdirSync(f.lockDir);
	// Backdate the directory well past pi's 10 s stale window, as an abandoned holder would have left it.
	const abandoned = new Date(Date.now() - 60_000);
	utimesSync(f.lockDir, abandoned, abandoned);
	const value = await withFileLock(f.file, () => "taken");
	assert.equal(value, "taken");
	// The stale lock was removed for the takeover and never recreated after the release.
	assert.equal(existsSync(f.lockDir), false);
});

test("withFileLock: gives up with LockBusyError once the retry budget is spent, leaving the lock directory alone", async (t) => {
	const f = lockFixture(t);
	mkdirSync(f.lockDir);
	// An instant sleep compresses the retry loop without changing the give-up contract.
	await assert.rejects(
		withFileLock(f.file, () => assert.fail("the critical section must not run on a busy lock"), {
			policy: { retries: 3 },
			io: { sleep: async () => {} },
		}),
		(error: unknown) => {
			assert.ok(error instanceof LockBusyError, "the store gives up with LockBusyError");
			assert.equal((error as LockBusyError).path, f.lockDir);
			return true;
		},
	);
	// A live lock is never reaped on give-up: it stays for its holder to release.
	assert.equal(existsSync(f.lockDir), true);
});

test("withFileLock: interlocks with the real proper-lockfile in both directions", async (t) => {
	const f = lockFixture(t);

	// Direction 1: the peer holds the lock first; withFileLock must wait for the release, then write.
	const holding = spawnPeer(f.file, 400, "fromPeer");
	await holding.locked;
	await withFileLock(f.file, () => addKey(f.file, "fromCael", "cael"));
	await holding.done;

	// Direction 2: the peer pauses after printing `ready`, so withFileLock's synchronous mkdir prefix
	// wins deterministically; the peer must then wait out the 300 ms hold inside the critical section
	// and take over only after the release.
	const hold = new Int32Array(new SharedArrayBuffer(4));
	const waiting = spawnPeer(f.file, 0, "fromPeer2");
	await waiting.ready;
	const held = withFileLock(f.file, () => {
		addKey(f.file, "fromCael2", "cael");
		const slept = Atomics.wait(hold, 0, 0, 300);
		assert.notEqual(slept, "not-equal");
	});
	await held;
	await waiting.done;

	const final = JSON.parse(readFileSync(f.file, "utf8")) as Record<string, unknown>;
	// Both of the peer's keys survived next to both of Cael's: neither writer clobbered the other.
	assert.equal(final.fromPeer, String(holding.pid));
	assert.equal(final.fromPeer2, String(waiting.pid));
	assert.equal(final.fromCael, "cael");
	assert.equal(final.fromCael2, "cael");
});
