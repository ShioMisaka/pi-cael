import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CAEL_VERSION, MIN_PI_VERSION } from "../src/version.ts";

test("version: CAEL_VERSION equals package.json and the pi floor is the version this release was verified on", () => {
	const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
	assert.equal(CAEL_VERSION, pkg.version);
	assert.equal(MIN_PI_VERSION, "1.10.0");
});
