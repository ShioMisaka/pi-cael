import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { sep } from "node:path";
import { test } from "node:test";

// Windows' npm is a `.cmd` shim, which Node refuses to execFile directly, so the command goes through a shell there —
// as one string, because Node 24 deprecates handing a shell an argument list (DEP0190); POSIX resolves `npm` without one.
const pack = () => {
	const { stdout } =
		process.platform === "win32"
			? spawnSync("npm pack --dry-run --json", { encoding: "utf8", shell: true })
			: spawnSync("npm", ["pack", "--dry-run", "--json"], { encoding: "utf8" });
	return (JSON.parse(stdout) as { files: { path: string }[] }[])[0].files.map((f) => f.path);
};

test("pack: the npm tarball carries every entry, every src module, the schema and the docs — and nothing from test/ or scripts/", () => {
	const packed = pack();
	// Assertions over entries/ and schemas/settings.schema.json arrive with the tasks that create them; until then only what exists is asserted.
	// readdirSync separates directories with the platform's own separator, while a tarball entry always uses `/`.
	const onDisk = [
		...readdirSync("src", { recursive: true, encoding: "utf8" })
			.filter((p) => p.endsWith(".ts"))
			.map((p) => `src/${p.split(sep).join("/")}`),
		...readdirSync("entries", { encoding: "utf8" })
			.filter((p) => p.endsWith(".ts"))
			.map((p) => `entries/${p}`),
		"README.md",
		"README_zh.md",
		"CHANGELOG.md",
		"LICENSE",
		"schemas/settings.schema.json",
	];
	for (const f of onDisk) assert.ok(packed.includes(f), `${f} is packed`);
	assert.ok(!packed.some((p) => p.startsWith("test/") || p.startsWith("scripts/")));
	assert.deepEqual(
		packed.filter((p) => !p.endsWith(".ts")).sort(),
		["CHANGELOG.md", "LICENSE", "README.md", "README_zh.md", "package.json", "schemas/settings.schema.json"].sort(),
	);
});
