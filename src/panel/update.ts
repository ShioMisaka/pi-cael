import { activeBindings, clamp, type Env, matches } from "./keys.ts";
import type { Model, Task } from "./model.ts";

export interface Result {
	readonly model: Model;
	readonly tasks: readonly Task[];
}

/**
 * The panel's one input path: the first active binding that applies to this model and matches this key
 * runs; anything else leaves the model as it was. A key that acts clears the last hint, and the run may
 * set its own — the hint line belongs to what is happening now.
 */
export function update(model: Model, data: string, env: Env): Result {
	const ready = clamp(model);
	for (const binding of activeBindings(ready)) {
		if (!binding.when(ready) || !matches(env, binding, data)) continue;
		return binding.run({ ...ready, hint: undefined }, env, data);
	}
	return { model: ready, tasks: [] };
}
