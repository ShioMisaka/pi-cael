// A peer writer for the interlock tests: it takes the real proper-lockfile pi ships with — the same
// library and the same `lockfile.lockSync(path, { realpath: false })` call pi makes — holds the lock for
// a given number of milliseconds, adds one key to the file and releases. Run directly:
// `node test/support/peer-lock.mjs <file> <holdMs> <key>`; it prints `locked` once the lock is held.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { lockSync } = require(require.resolve("proper-lockfile"));

const [file, holdMs, key] = process.argv.slice(2);

// pi locks once and gives up on ELOCKED, and the sync api refuses a retries option, so this peer waits
// by hand: the test spawns it while another writer holds the lock and needs it to take over afterwards.
const release = (() => {
	for (;;) {
		try {
			return lockSync(file, { realpath: false });
		} catch (error) {
			if (error.code !== "ELOCKED") throw error;
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
		}
	}
})();

// The parent starts its own write only after this line, so printing is the hand-off point of both
// interlock directions: peer-first and cael-first.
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
