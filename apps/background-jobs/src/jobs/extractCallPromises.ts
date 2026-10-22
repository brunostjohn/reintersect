import { Effect } from "effect";
import { extractCallPromises } from "#dmExtras/promises/call";
import { ExtractCallPromisesDefinition } from "#jobDefinitions/extractCallPromises";
import { implementJob } from "#lib/jobs/index";

export const ExtractCallPromises = implementJob(ExtractCallPromisesDefinition, {
  run: Effect.fn("ExtractCallPromisesJob.run")(function* (payload) {
    yield* extractCallPromises(payload);
  }),
});
