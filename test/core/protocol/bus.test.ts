import assert from "node:assert/strict";
import { test } from "node:test";
import { type Bus, busOf, onMessage, requestId, send } from "../../../src/core/protocol/bus.ts";
import { CHANNELS } from "../../../src/core/protocol/contract.ts";
import { decodeQuery, decodeRegister } from "../../../src/core/protocol/decode.ts";

/** A tiny stand-in for pi's event bus: handlers are recorded per channel and `emit` runs them synchronously. */
function fakeBus(): Bus {
	const handlers = new Map<string, Set<(data: unknown) => void>>();
	return {
		on(channel, handler) {
			const set = handlers.get(channel) ?? new Set();
			set.add(handler);
			handlers.set(channel, set);
			return () => set.delete(handler);
		},
		emit(channel, data) {
			for (const handler of handlers.get(channel) ?? []) handler(data);
		},
	};
}

test("bus: onMessage drops what its decoder rejects and can be unsubscribed", () => {
	const seen: string[] = [];
	const bus = fakeBus();
	const off = onMessage(bus, CHANNELS.query, decodeQuery, (m) => seen.push(m.requestId));
	bus.emit(CHANNELS.query, { protocol: 1, requestId: "a", panelVersion: "0.1.0" });
	bus.emit(CHANNELS.query, { protocol: 1 });
	off();
	bus.emit(CHANNELS.query, { protocol: 1, requestId: "b", panelVersion: "0.1.0" });
	assert.deepEqual(seen, ["a"]);
});

test("bus: a message whose decoding throws is dropped without rejecting the dispatch", () => {
	const seen: string[] = [];
	const bus = fakeBus();
	onMessage(bus, CHANNELS.register, decodeRegister, (m) => seen.push(m.id));
	// A live object with a throwing getter is indistinguishable from data on the bus: the dispatch survives it.
	const hostile: Record<string, unknown> = {
		protocol: 1,
		id: "hostile",
		kind: "plugin",
		version: "1.0.0",
		status: "ok",
		table: {},
		enabled: true,
		inUse: {},
		loaded: {},
	};
	Object.defineProperty(hostile, "title", {
		enumerable: true,
		get() {
			throw new Error("boom");
		},
	});
	assert.doesNotThrow(() => bus.emit(CHANNELS.register, hostile));
	assert.deepEqual(seen, []);
});

test("bus: busOf wraps pi.events so send emits the message whole through it", () => {
	const events = fakeBus();
	const pi = { events };
	const seen: unknown[] = [];
	events.on("cael:query", (data) => seen.push(data));
	send(busOf(pi), CHANNELS.query, { protocol: 1, requestId: "q", panelVersion: "0.1.0" });
	assert.deepEqual(seen, [{ protocol: 1, requestId: "q", panelVersion: "0.1.0" }]);
});

test("bus: requestId is pid-counter and the counter grows with every call", () => {
	const first = requestId();
	const second = requestId();
	const [pid, counter] = first.split("-");
	assert.equal(pid, String(process.pid));
	assert.equal(Number(counter) + 1, Number(second.split("-")[1]));
});
