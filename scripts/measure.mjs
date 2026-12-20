// The two measurements of requirement N3. Run it on the machine the numbers are reported for.
//
//   node scripts/measure.mjs [--runs 10] [--render-only]
//
// Startup: a throwaway profile runs `pi -p hi` `runs` times without Cael and `runs` times with its
// entries installed, and reports median and p90 per set. Render: `view()` over the test sample, the home
// and the settings page, at 40, 80 and 120 columns, in English and Chinese, 300 calls per cell.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

const ROOT = pathToFileURL("./").href;
const args = process.argv.slice(2);
const runs = Number(args[args.indexOf("--runs") + 1] ?? 10);
const RENDER_ONLY = args.includes("--render-only");
const PI = process.env.PI_BIN ?? "pi";

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
const stats = (values) => {
	const sorted = [...values].sort((a, b) => a - b);
	return { median: quantile(sorted, 0.5), p90: quantile(sorted, 0.9) };
};

async function startup() {
	const profile = mkdtempSync(tmpdir() + "/cael-measure-");
	const env = { ...process.env, PI_CODING_AGENT_DIR: profile };
	writeFileSync(`${profile}/settings.json`, "{}\n");
	const time = () => {
		const started = performance.now();
		// The prompt fails on purpose: with no provider the run ends at once, so only the load is timed.
		spawnSync(PI, ["-p", "hi"], { env, stdio: "ignore" });
		return performance.now() - started;
	};
	try {
		for (let i = 0; i < 3; i += 1) time();
		const bare = Array.from({ length: runs }, time);
		spawnSync(PI, ["install", ROOT], { env, stdio: "ignore" });
		for (let i = 0; i < 3; i += 1) time();
		const withCael = Array.from({ length: runs }, time);
		return [
			["without Cael", stats(bare)],
			["with the four entries", stats(withCael)],
		];
	} finally {
		rmSync(profile, { recursive: true, force: true });
	}
}

async function render() {
	const { start, frame } = await import("../test/support/panel.ts");
	const { view } = await import("../src/panel/index.ts");
	const rows = [];
	for (const page of ["home", "settings"]) {
		for (const width of [40, 80, 120]) {
			for (const lang of ["en", "zh"]) {
				const model = { ...start({}, page === "settings" ? "enhance" : ""), lang };
				const samples = [];
				for (let i = 0; i < 30; i += 1) view(model, frame(width, { lang }));
				for (let round = 0; round < 10; round += 1) {
					const started = performance.now();
					for (let i = 0; i < 30; i += 1) view(model, frame(width, { lang }));
					samples.push(((performance.now() - started) / 30) * 1000);
				}
				const { median, p90 } = stats(samples);
				rows.push([page, width, lang, Math.round(median), Math.round(p90)]);
			}
		}
	}
	return rows;
}

const ms = (n) => `${n.toFixed(0)} ms`;
console.log("| Measurement | Median | p90 |");
console.log("| --- | --- | --- |");
if (!RENDER_ONLY) {
	for (const [name, { median, p90 }] of await startup()) console.log(`| startup, ${name} (${runs} runs) | ${ms(median)} | ${ms(p90)} |`);
}
for (const [page, width, lang, median, p90] of await render()) {
	console.log(`| render ${page}, ${width} columns, ${lang} (300 calls) | ${(median / 1000).toFixed(1)} ms | ${(p90 / 1000).toFixed(1)} ms |`);
}
