import { Effect, Schema } from "effect";
import { runChatImportSweep } from "#chatImport/sweep";
import { createJob } from "#lib/jobs/index";

export const ChatImportSweep = createJob({
  id: "chat-import-sweep",
  payload: Schema.Struct({}),
  concurrency: 1,
  run: Effect.fn("ChatImportSweepJob.run")(function* () {
    yield* runChatImportSweep;
  }),
});
