import { Effect } from "effect";
import { runChatImportSweep } from "#chatImport/sweep";
import { ChatImportSweepDefinition } from "#jobDefinitions/chatImportSweep";
import { implementJob } from "#lib/jobs/index";

export const ChatImportSweep = implementJob(ChatImportSweepDefinition, {
  run: Effect.fn("ChatImportSweepJob.run")(function* () {
    yield* runChatImportSweep;
  }),
});
