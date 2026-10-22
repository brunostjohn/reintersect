import { Effect } from "effect";
import { scopeImportedEmoji } from "#chatImport/emojiScope";
import { ChatImportScopeEmojiDefinition } from "#jobDefinitions/chatImportScopeEmoji";
import { implementJob } from "#lib/jobs/index";

export const ChatImportScopeEmoji = implementJob(ChatImportScopeEmojiDefinition, {
  run: Effect.fn("ChatImportScopeEmojiJob.run")(function* ({ importId }) {
    yield* scopeImportedEmoji(importId);
  }),
  onFinalFailure: ({ importId }: { importId: string }) =>
    Effect.logWarning(
      "Imported emoji scoping exhausted its attempts; the emoji stay workspace-wide",
      {
        importId,
      },
    ),
});
