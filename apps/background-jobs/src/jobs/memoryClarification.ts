import { Effect } from "effect";
import { MemoryClarificationDefinition } from "#jobDefinitions/memoryClarification";
import { implementJob } from "#lib/jobs/index";
import { openMemoryClarification } from "#memory/initiations/clarification";

export const MemoryClarification = implementJob(MemoryClarificationDefinition, {
  run: Effect.fn("jobs.memoryClarification")(function* (payload) {
    yield* openMemoryClarification(payload);
  }),
});
