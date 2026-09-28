import { Effect, Schema } from "effect";
import { createJob, LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";
import { seedSlackImportMemory } from "#slackImport/memorySeed";

export const SeedSlackImportMemory = createJob({
  id: "seed-slack-import-memory",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({
    importId: Schema.String,
    startedAtMs: Schema.optional(Schema.Number),
  }),
  concurrency: 2,
  run: Effect.fn("SeedSlackImportMemoryJob.run")(function* ({ importId, startedAtMs }) {
    yield* seedSlackImportMemory({ importId, startedAtMs });
  }),
});
