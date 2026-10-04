import { Effect, Schema } from "effect";
import { runMemberSuggestions } from "#chatImport/memberSuggestions/job";
import { createJob } from "#lib/jobs/index";

export const ChatImportSuggestMemberMatches = createJob({
  id: "chat-import-suggest-member-matches",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 4,
  run: Effect.fn("ChatImportSuggestMemberMatchesJob.run")(function* ({ importId }) {
    yield* runMemberSuggestions(importId);
  }),
  onFinalFailure: ({ importId }: { importId: string }) =>
    Effect.logWarning("Suggested member matches exhausted their attempts", { importId }),
});
