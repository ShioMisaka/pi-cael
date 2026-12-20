// A peer writer for the interlock tests: it takes the real proper-lockfile pi ships with — the same
// library and the same `lockfile.lockSync(path, { realpath: false })` call pi makes — holds the lock for
// a given number of milliseconds, adds one key to the file and releases. Run directly:
// `node test/support/peer-lock.mjs <file> <holdMs> <key>`; it prints `ready` before its first attempt
// and `locked` once the lock is held.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { lockSync } = require(require.resolve("proper-lockfile"));

const [file, holdMs, key] = process.argv.slice(2);

// The cael-first interlock reacts to this line and takes the lock while the peer is still pausing, so
// the peer pauses before every attempt — including the first — and then genuinely waits out whichever
// writer holds the file, exactly as a peer of pi would.
console.log("ready");

// pi locks once and gives up on ELOCKED, and the sync api refuses a retries option, so this peer waits
// by hand: the test spawns it while another writer holds the lock and needs it to take over afterwards.
const release = (() => {
	for (;;) {
		Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
		try {
			return lockSync(file, { realpath: false });
		} catch (error) {
			if (error.code !== "ELOCKED") throw error;
		}
	}
})();

// The peer-first interlock starts its own write only after this line: the lock is held from here on.
console.log("locked");

setTimeout(() => {
	let root = {};
	try {
		root = JSON.parse(readFileSync(file, "utf8"));
	} catch {
		// A missing or broken file is the first-run state for the peer too; its key starts the object.
	}
	root[key] = String(process.pid);
	writeFileSync(file, JSON.stringify(root, null, 2));
	release();
}, Number(holdMs));
