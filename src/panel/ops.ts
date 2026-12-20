/** The three operations the panel runs for a plugin, with the words pi's own CLI uses. */
export type PluginOp = "install" | "update" | "remove";

export type OpOutcome = "installed" | "updated" | "up-to-date" | "removed" | "failed" | "cancelled";

export interface OpResult {
	readonly outcome: OpOutcome;
	readonly detail?: string;
}

/** How to reach the pi binary: the running pi itself when its path is known, else `pi` on the PATH. */
export interface PiBinary {
	readonly command: string;
	readonly args: readonly string[];
}

export interface ExecResult {
	readonly stdout: string;
	readonly stderr: string;
	readonly code: number;
	readonly killed: boolean;
}

export interface Command {
	readonly command: string;
	readonly args: readonly string[];
}

/** What `pi update <source>` prints when there is nothing to do (measured, see docs/tech-notes.md). */
export const UP_TO_DATE = "is already up to date";

/** Four minutes: a git clone over a slow link, after which the operation is a failure, not a hang. */
export const OP_TIMEOUT_MS = 240_000;

/** The running pi is `[process.execPath, process.argv[1]]`; without `argv[1]` only the PATH's `pi` is left. */
export function piBinary(argv: readonly (string | undefined)[] = process.argv): PiBinary {
	const entry = argv[1];
	return entry === undefined ? { command: "pi", args: [] } : { command: process.execPath, args: [entry] };
}

/** The child process of one operation. Update always names its source: the bare `pi update` updates nothing. */
export function opCommand(binary: PiBinary, op: PluginOp, source: string): Command {
	return { command: binary.command, args: [...binary.args, op, source] };
}

/** Moving a plugin to a new address is two operations in order: out under the old, in under the new. */
export function switchSource(binary: PiBinary, from: string, to: string): readonly Command[] {
	return [opCommand(binary, "remove", from), opCommand(binary, "install", to)];
}

/** The command as a person would type it: the running binary's own path reads as `pi`. */
export function shown(command: Command): string {
	const [verb, target] = command.args.slice(-2);
	return `pi ${verb} ${target}`;
}

const lastLine = (text: string): string => text.trim().split("\n").at(-1) ?? "";

/** What a finished child process means for the operation; an abort is the user's doing, a timeout is not. */
export function classify(op: PluginOp, result: ExecResult, aborted: boolean): OpResult {
	if (result.killed) return aborted ? { outcome: "cancelled" } : { outcome: "failed", detail: "timed out" };
	if (result.code !== 0) return { outcome: "failed", detail: lastLine(result.stderr) || lastLine(result.stdout) };
	if (op === "update" && result.stdout.includes(UP_TO_DATE)) return { outcome: "up-to-date" };
	return { outcome: op === "install" ? "installed" : op === "update" ? "updated" : "removed" };
}

/** The source as a row or a hint names it: the last two path segments of a git address, the file name otherwise. */
export function shortSource(source: string): string {
	const parts = source.replace(/^git:/, "").split("/");
	return parts.slice(-1).at(-1) ?? source;
}
