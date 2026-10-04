import { Effect, Schema } from "effect";
import { scopeImportedEmoji } from "#chatImport/emojiScope";
import { createJob } from "#lib/jobs/index";

export const ChatImportScopeEmoji = createJob({
  id: "chat-import-scope-emoji",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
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
