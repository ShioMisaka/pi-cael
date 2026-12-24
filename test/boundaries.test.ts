import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// The layering guard of roadmap §A.3: every later task must keep these contracts green. The guard reads the
// repository's text rather than its module graph, so it holds before anything is even imported: it scans every
// `.ts` file under `src/` and `entries/`, collects each import specifier and resolves the relative ones to
// repository paths.

const ROOT = path.resolve(import.meta.dirname, "..");

const PEER_PACKAGES = ["@earendil-works/pi-coding-agent", "@earendil-works/pi-tui"] as const;

/** Every `.ts` file under `dir`, as repo-root-relative posix paths; an absent directory yields an empty list (`entries/` does not exist yet). */
function sourceFiles(dir: string): string[] {
	const abs = path.join(ROOT, dir);
	if (!existsSync(abs)) return [];
	return readdirSync(abs, { recursive: true, encoding: "utf8" })
		.filter((entry) => entry.endsWith(".ts"))
		.map((entry) => path.posix.join(dir, entry.replaceAll("\\", "/")));
}

const files = [...sourceFiles("src"), ...sourceFiles("entries")];

const STATIC_PATTERNS = [
	/from\s*"([^"]+)"/g, // static imports and `export … from`
	/\bimport\s*"([^"]+)"/g, // side-effect imports
] as const;
const DYNAMIC_PATTERN = /\bimport\(\s*"([^"]+)"\s*\)/g; // dynamic imports
const SPECIFIER_PATTERNS = [...STATIC_PATTERNS, DYNAMIC_PATTERN] as const;

/** Every import specifier in a source text: `from "…"`, `import "…"` and `import("…")`, including `import type` and `export … from`. */
function specifiersIn(source: string, patterns: readonly RegExp[] = SPECIFIER_PATTERNS): string[] {
	const found = new Set<string>();
	for (const pattern of patterns) for (const m of source.matchAll(pattern)) found.add(m[1]!);
	return [...found];
}

function specifiersOf(file: string): string[] {
	return specifiersIn(readFileSync(path.join(ROOT, file), "utf8"));
}

/** The imports of a file that load a module: the static ones without the `import type` statements, which are erased before anything loads. */
function runtimeSpecifiersOf(file: string): string[] {
	const runtime = readFileSync(path.join(ROOT, file), "utf8").replaceAll(/^(?:import|export)\s+type\s[^;]*;/gm, "");
	return specifiersIn(runtime, STATIC_PATTERNS);
}

/** A relative specifier resolved to a repo-root-relative posix path, or `undefined` when it is a bare one. */
function resolvesTo(file: string, spec: string): string | undefined {
	if (!spec.startsWith(".")) return undefined;
	return path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
}

/** Whether `p` is the directory `dir` itself or anywhere inside its subtree. */
const within = (p: string, dir: string): boolean => p === dir || p.startsWith(`${dir}/`);

test("layers: core imports only node builtins, the two peer packages and files inside src/core", () => {
	// The core travels verbatim into the plugin, so it cannot reach for anything the host does not carry. The
	// facade is the first file the guard requires: without it there is no core to guard at all.
	const facade = "src/core/index.ts";
	assert.ok(
		existsSync(path.join(ROOT, facade)),
		"src/core does not exist yet — the guard requires the core's facade src/core/index.ts",
	);
	for (const file of files.filter((f) => within(f, "src/core"))) {
		for (const spec of specifiersOf(file)) {
			const peer = PEER_PACKAGES.some((name) => spec === name || spec.startsWith(`${name}/`));
			const internal = resolvesTo(file, spec)?.startsWith("src/core/") ?? false;
			assert.ok(
				spec.startsWith("node:") || peer || internal,
				`${file} imports "${spec}": the core imports only node:* builtins, the two peer packages and itself`,
			);
		}
	}
});

test("layers: nothing imports @earendil-works/pi-ai, and src/ and entries/ never import a devDependency", () => {
	const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as {
		peerDependencies: Record<string, string>;
		devDependencies: Record<string, string>;
	};
	// The two peers are installed as devDependencies too, so `npm test` resolves them; every other
	// devDependency — proper-lockfile among them — is build- and test-only and must stay out of src/ and entries/.
	const devOnly = Object.keys(pkg.devDependencies).filter((name) => !(name in pkg.peerDependencies));
	for (const file of files) {
		for (const spec of specifiersOf(file)) {
			assert.ok(
				spec !== "@earendil-works/pi-ai" && !spec.startsWith("@earendil-works/pi-ai/"),
				`${file} imports "${spec}": nothing in Cael imports @earendil-works/pi-ai (N1)`,
			);
			const devDep = devOnly.find((name) => spec === name || spec.startsWith(`${name}/`));
			assert.ok(devDep === undefined, `${file} imports "${devDep}", a devDependency, under src/ or entries/`);
		}
	}
});

test("layers: a subsystem's internals are reached only through its index.ts", () => {
	// A subsystem is any directory under src/ that contains an index.ts. Its index is the only door for
	// importers outside it, so its internals can be rearranged without touching callers; files inside the
	// subsystem reach their own siblings directly.
	const subsystems = files
		.filter((file) => file.startsWith("src/") && path.posix.basename(file) === "index.ts")
		.map((file) => path.posix.dirname(file));
	for (const file of files.filter((f) => !f.startsWith("entries/"))) {
		for (const dir of subsystems) {
			if (within(file, dir)) continue;
			for (const spec of specifiersOf(file)) {
				const target = resolvesTo(file, spec);
				if (target === undefined || !within(target, dir)) continue;
				assert.equal(
					target,
					`${dir}/index.ts`,
					`${file} imports "${spec}": outside ${dir}, the subsystem is reached only through ${dir}/index.ts`,
				);
			}
		}
	}
});

// An entry's static reach is deliberately wider than the facade rule: it carries its own table so the
// guard can report and switch the feature before the feature's code loads. The dedicated rule below
// is what holds entries to that shape — the subsystem rule above leaves entries to it.
test("components: a component imports only its own folder, the core facade, builtins and the peer packages", () => {
	for (const file of files.filter((f) => within(f, "src/components"))) {
		const own = path.posix.dirname(file);
		for (const spec of specifiersOf(file)) {
			const peer = PEER_PACKAGES.some((name) => spec === name || spec.startsWith(`${name}/`));
			const target = resolvesTo(file, spec);
			const ownFolder = target?.startsWith(`${own}/`) ?? false;
			const facade = target === "src/core/index.ts";
			// The descriptor names the package version, so `src/version.ts` rides with the facade.
			const version = target === "src/version.ts";
			assert.ok(
				spec.startsWith("node:") || peer || ownFolder || facade || version,
				`${file} imports "${spec}": a component imports only its own folder, src/core/index.ts, src/version.ts, node:* and the peer packages`,
			);
		}
	}
});

test("entries: an entry imports only the core facade, the version constants and its own table", () => {
	for (const file of files.filter((f) => within(f, "entries"))) {
		const name = path.posix.basename(file, ".ts");
		for (const spec of specifiersOf(file)) {
			const target = resolvesTo(file, spec);
			// The dynamic import of the feature facade counts as "its own": the guard sees the table, the
			// feature loads late. Everything else the entry needs is the core facade or the version constants.
			const allowed =
				target === "src/core/index.ts" ||
				target === "src/version.ts" ||
				target === `src/components/${name}/index.ts` ||
				target === `src/components/${name}/settings.ts` ||
				// The panel's table lives in its own file, which imports nothing but the core. The panel is the one
				// feature whose facade is not what the entry loads late: the facade re-exports its whole UI, and
				// the entry must not pay for that on every start, so it loads the feature's wiring instead.
				target === "src/panel/settings.ts" ||
				(name === "panel" && target === "src/panel/feature.ts");
			assert.ok(
				allowed,
				`${file} imports "${spec}": an entry imports only src/core/index.ts, src/version.ts and its own feature's table or facade`,
			);
		}
	}
});

test("layers: the store may import settings at runtime, settings' runtime reach into the store is the pure reader", () => {
	// The store's write path calls the settings helpers, so the runtime edge points one way: store → settings.
	// The settings side borrows the store's types as `import type`, and its one runtime import is the pure
	// JSON reader; if a settings module ever reached the lock or the writer, a pure read could take locks
	// and write, and the safe direction the store's own write relies on would be gone.
	const READ_SIDE = new Set(["readJsonFile"]);
	for (const file of files.filter((f) => within(f, "src/core/settings"))) {
		const source = readFileSync(path.join(ROOT, file), "utf8");
		// `import type` and `export type` are erased at runtime, so stripping them leaves the runtime graph;
		// what remains must name the reader and nothing else from the store.
		const runtime = source.replaceAll(/^(?:import|export)\s+type\s[^;]*;/gm, "");
		for (const names of runtime.matchAll(/(?:import|export)\s*\{([^}]*)\}\s*from\s*"[^"]*\/store\/index\.ts"/g)) {
			for (const imported of names[1]!.split(",")) {
				const name = imported
					.trim()
					.replace(/^type\s+/, "")
					.split(" as ")[0]!
					.trim();
				if (name === "") continue;
				assert.ok(
					READ_SIDE.has(name),
					`${file} imports "${name}" from the store at runtime: settings' runtime reach is the pure reader`,
				);
			}
		}
	}
	// The one runtime edge the other way must exist, and it must take the settings helpers through their facade.
	assert.ok(
		specifiersOf("src/core/store/settings-store.ts").includes("../settings/index.ts"),
		"the store holds the runtime edge and reaches settings only through src/core/settings/index.ts",
	);
});

test("layers: the panel imports only its own folder, the core facade, the version constants, builtins and the peers, never a component", () => {
	// The panel is one subsystem with one door, and it must never reach into a component: the manifest and
	// the protocol are how it learns about them, so a component can change without the panel noticing.
	for (const file of files.filter((f) => within(f, "src/panel"))) {
		for (const spec of specifiersOf(file)) {
			const peer = PEER_PACKAGES.some((name) => spec === name || spec.startsWith(`${name}/`));
			const target = resolvesTo(file, spec);
			const own = target?.startsWith("src/panel/") ?? false;
			const allowed = target === "src/core/index.ts" || target === "src/version.ts";
			assert.ok(
				spec.startsWith("node:") || peer || own || allowed,
				`${file} imports "${spec}": the panel imports only its own folder, src/core/index.ts, src/version.ts, node:* builtins and the peer packages`,
			);
			assert.ok(
				target?.startsWith("src/components/") !== true,
				`${file} imports "${spec}": the panel never imports a component`,
			);
		}
	}
});

// The panel's UI is the one part of Cael a session never needs until /cael runs, and pi loads every module an
// entry reaches before it draws its first frame. So the entry reaches the feature's wiring, and the wiring
// reaches the UI through one dynamic import and nothing static. This list is the whole startup path inside the
// panel: a new startup import is a deliberate line here, not a quiet few dozen milliseconds on every start.
const PANEL_STARTUP = new Set([
	"src/panel/feature.ts", // the wiring: /cael's first step and the session_start notices
	"src/panel/settings.ts", // the table the entry carries
	"src/panel/catalog.ts", // the completions, and the old status bar's address for the notices
	"src/panel/status-bar-table.ts", // the catalog re-exports it
	"src/panel/manifest.ts", // the completions
	"src/panel/collect.ts", // the round the startup notices are built from
	"src/panel/messages.ts", // what the notices say
	"src/panel/notices.ts", // the two startup notices
	"src/panel/model.ts", // legacyInEffect, which the legacy notice counts with
	"src/panel/ops.ts", // where the running pi binary is, for the plugin operations
]);

test("panel: the startup path imports no panel UI; the UI loads when /cael first runs", () => {
	// Every module pi loads for the entry before its first frame: what the entry carries, plus what the guard
	// loads inside start(), each followed through the imports that survive type stripping. A dynamic import
	// below the entry is the lazy edge this test protects, so it is not followed.
	const loaded = new Set<string>();
	const walk = (file: string): void => {
		if (loaded.has(file)) return;
		loaded.add(file);
		for (const spec of runtimeSpecifiersOf(file)) {
			const target = resolvesTo(file, spec);
			if (target !== undefined) walk(target);
		}
	};
	const entry = "entries/panel.ts";
	walk(entry);
	const late = specifiersIn(readFileSync(path.join(ROOT, entry), "utf8"), [DYNAMIC_PATTERN]);
	for (const spec of late) {
		const target = resolvesTo(entry, spec);
		if (target !== undefined) walk(target);
	}
	for (const file of loaded) {
		assert.ok(
			!within(file, "src/panel") || PANEL_STARTUP.has(file),
			`${file} loads while pi starts: the panel's UI loads when /cael first runs, or it joins PANEL_STARTUP on purpose`,
		);
	}
	// The list stays honest: a file nothing on the startup path imports anymore leaves it.
	for (const file of PANEL_STARTUP) {
		assert.ok(loaded.has(file), `${file} is on the panel's startup list but nothing on the startup path imports it`);
	}
	const wiring = specifiersOf("src/panel/feature.ts");
	assert.ok(wiring.includes("./show.ts"), "src/panel/feature.ts no longer reaches ./show.ts");
	assert.ok(
		!runtimeSpecifiersOf("src/panel/feature.ts").includes("./show.ts"),
		"src/panel/feature.ts imports ./show.ts statically: the UI would load on every start again",
	);
});
