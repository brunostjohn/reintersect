import { Effect } from "effect";
import { runMemberSuggestions } from "#chatImport/memberSuggestions/job";
import { ChatImportSuggestMemberMatchesDefinition } from "#jobDefinitions/chatImportSuggestMemberMatches";
import { implementJob } from "#lib/jobs/index";

export const ChatImportSuggestMemberMatches = implementJob(
  ChatImportSuggestMemberMatchesDefinition,
  {
    run: Effect.fn("ChatImportSuggestMemberMatchesJob.run")(function* ({ importId }) {
      yield* runMemberSuggestions(importId);
    }),
    onFinalFailure: ({ importId }: { importId: string }) =>
      Effect.logWarning("Suggested member matches exhausted their attempts", { importId }),
  },
);
