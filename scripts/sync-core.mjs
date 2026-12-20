#!/usr/bin/env node
// Keeps the status bar plugin's verbatim copy of src/core honest (contract C-8): this script copies every
// `.ts` and `.json` below the core into `<plugin-root>/src/core/` and records a sha256 per file in
// sync-manifest.json, so the plugin's own test can refuse a hand-edited copy. Hashes are taken over text
// with \r\n normalised to \n, because a Windows checkout with `core.autocrlf=true` must still verify.
//
//   node scripts/sync-core.mjs --source <core-dir> --target <plugin-root>          copy, write the manifest
//   node scripts/sync-core.mjs --source <core-dir> --target <plugin-root> --check  compare, exit 1 on drift
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const MANIFEST = "sync-manifest.json";
const DEFAULT_SOURCE = fileURLToPath(new URL("../src/core", import.meta.url));
const INCLUDE = /\.(ts|json)$/;

const normalise = (text) => text.replace(/\r\n/g, "\n");
const digest = (text) => createHash("sha256").update(normalise(text)).digest("hex");

const walk = (dir) =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]));
const sourcesOf = (root) =>
	walk(root)
		.filter((file) => INCLUDE.test(file))
		.map((file) => relative(root, file).split(sep).join("/"))
		.sort();

// The manifest carries the core's own identity, parsed from the source text so the script never imports the library it copies.
const coreVersionOf = (source) => {
	const version = readFileSync(join(source, "version.ts"), "utf8").match(/export const CORE_VERSION = "([^"]+)"/)?.[1];
	if (!version) {
		console.error(`sync-core: cannot parse CORE_VERSION from ${join(source, "version.ts")}`);
		process.exit(2);
	}
	return version;
};

const syncCore = (source, core) => {
	const sources = sourcesOf(source);
	mkdirSync(core, { recursive: true });
	for (const path of sources) {
		const dest = join(core, path);
		mkdirSync(dirname(dest), { recursive: true });
		copyFileSync(join(source, path), dest);
		console.log(`${path}: copied`);
	}
	const manifest = {
		source: "ShioMisaka/pi-cael",
		coreVersion: coreVersionOf(source),
		files: sources.map((path) => ({ path, sha256: digest(readFileSync(join(source, path), "utf8")) })),
	};
	writeFileSync(join(core, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
};

const checkCore = (source, core) => {
	const problems = [];
	const sources = sourcesOf(source);
	for (const path of sources) {
		const copy = join(core, path);
		if (!existsSync(copy)) problems.push(`${path}: missing in target`);
		else if (normalise(readFileSync(join(source, path), "utf8")) !== normalise(readFileSync(copy, "utf8")))
			problems.push(`${path}: differs from source`);
	}
	// The manifest is written by this script itself, so it can never count as an extra file in the copy.
	for (const path of existsSync(core) ? sourcesOf(core) : [])
		if (path !== MANIFEST && !sources.includes(path)) problems.push(`${path}: not in source`);
	return problems;
};

const parseArgs = (argv) => {
	const parsed = { source: undefined, target: undefined, check: false, usage: false };
	for (let i = 0; i < argv.length; i++) {
		if (argv[i] === "--check") parsed.check = true;
		else if (argv[i] === "--source" && argv[i + 1]) parsed.source = argv[++i];
		else if (argv[i] === "--target" && argv[i + 1]) parsed.target = argv[++i];
		else parsed.usage = true;
	}
	return parsed;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const { source = DEFAULT_SOURCE, target, check, usage } = parseArgs(process.argv.slice(2));
	if (usage || !target) {
		console.error("usage: node scripts/sync-core.mjs --source <core-dir> --target <plugin-root> [--check]");
		process.exit(2);
	}
	const core = join(target, "src", "core");
	if (check) {
		const problems = checkCore(source, core);
		if (problems.length > 0) {
			console.log(problems.join("\n"));
			process.exit(1);
		}
		console.log(`core is in sync (${sourcesOf(source).length} files)`);
	} else {
		syncCore(source, core);
	}
}
