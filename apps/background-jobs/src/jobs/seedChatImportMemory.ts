import { Effect, Schema } from "effect";
import { seedChatImportMemory } from "#chatImport/memorySeed";
import { createJob, LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";

export const SeedChatImportMemory = createJob({
  id: "seed-chat-import-memory",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({
    importId: Schema.String,
    startedAtMs: Schema.optional(Schema.Number),
  }),
  concurrency: 2,
  run: Effect.fn("SeedChatImportMemoryJob.run")(function* ({ importId, startedAtMs }) {
    yield* seedChatImportMemory({ importId, startedAtMs });
  }),
});
