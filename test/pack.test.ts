import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { test } from "node:test";

// Windows' npm is a `.cmd` shim, which Node refuses to execFile directly, so the spawn must go through a shell there; POSIX resolves `npm` without one.
const pack = () => {
	const { stdout } = spawnSync("npm", ["pack", "--dry-run", "--json"], {
		encoding: "utf8",
		shell: process.platform === "win32",
	});
	return (JSON.parse(stdout) as { files: { path: string }[] }[])[0].files.map((f) => f.path);
};

test("pack: the npm tarball carries every entry, every src module, the schema and the docs — and nothing from test/ or scripts/", () => {
	const packed = pack();
	// Assertions over entries/ and schemas/settings.schema.json arrive with the tasks that create them; until then only what exists is asserted.
	const onDisk = [
		...readdirSync("src", { recursive: true, encoding: "utf8" })
			.filter((p) => p.endsWith(".ts"))
			.map((p) => `src/${p}`),
		"README.md",
		"README_zh.md",
		"CHANGELOG.md",
		"LICENSE",
	];
	for (const f of onDisk) assert.ok(packed.includes(f), `${f} is packed`);
	assert.ok(!packed.some((p) => p.startsWith("test/") || p.startsWith("scripts/")));
	assert.deepEqual(
		packed.filter((p) => !p.endsWith(".ts")).sort(),
		["CHANGELOG.md", "LICENSE", "README.md", "README_zh.md", "package.json"].sort(),
	);
});
