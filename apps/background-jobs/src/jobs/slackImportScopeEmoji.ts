import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { scopeImportedEmoji } from "#slackImport/emojiScope";

export const SlackImportScopeEmoji = createJob({
  id: "slack-import-scope-emoji",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("SlackImportScopeEmojiJob.run")(function* ({ importId }) {
    yield* scopeImportedEmoji(importId);
  }),
});
