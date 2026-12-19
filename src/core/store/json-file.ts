/** A JSON object as it sits in a settings file: keys mapped to arbitrary JSON values, never mutated in place. */
export interface JsonObject {
	readonly [key: string]: unknown;
}

/** What one settings file yielded: its parsed root, or why there is no root. */
export type FileState =
	| { readonly status: "ok"; readonly root: JsonObject }
	| { readonly status: "missing" }
	| { readonly status: "invalid"; readonly reason: "syntax" | "not-an-object"; readonly error: string };

const isBranch = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Parses strict JSON after stripping a leading UTF-8 BOM; the top level must be an object, as in pi's settings. */
export function parseJson(text: string): FileState {
	const stripped = text.startsWith("\uFEFF") ? text.slice(1) : text;
	let parsed: unknown;
	try {
		parsed = JSON.parse(stripped);
	} catch (error) {
		return { status: "invalid", reason: "syntax", error: error instanceof Error ? error.message : String(error) };
	}
	if (!isBranch(parsed)) {
		return { status: "invalid", reason: "not-an-object", error: "the file's top level is not an object" };
	}
	return { status: "ok", root: parsed };
}

/** Byte-identical to pi's own writer: two-space indent and no final newline, so both sides write the same bytes. */
export function formatJson(root: unknown): string {
	return JSON.stringify(root, null, 2);
}
