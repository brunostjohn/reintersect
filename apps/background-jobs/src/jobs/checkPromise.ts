import { Effect } from "effect";
import { checkPromise } from "#dmExtras/promises/checkRun";
import { CheckPromiseDefinition } from "#jobDefinitions/checkPromise";
import { implementJob } from "#lib/jobs/index";

export const CheckPromise = implementJob(CheckPromiseDefinition, {
  run: Effect.fn("CheckPromiseJob.run")(function* (payload) {
    yield* checkPromise(payload);
  }),
});
