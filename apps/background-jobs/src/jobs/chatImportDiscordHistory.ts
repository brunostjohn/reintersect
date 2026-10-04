import { Effect, Schema } from "effect";
import { runDiscordHistory } from "#chatImport/discord/crawl/history";
import { createJob } from "#lib/jobs/index";

const ChatImportDiscordHistoryPayload = Schema.Struct({
  importId: Schema.String,
  restartKey: Schema.optional(Schema.String),
});

export const ChatImportDiscordHistory = createJob({
  id: "chat-import-discord-history",
  payload: ChatImportDiscordHistoryPayload,
  concurrency: 2,
  run: Effect.fn("ChatImportDiscordHistoryJob.run")(function* (payload) {
    yield* runDiscordHistory(payload);
  }),
  onFinalFailure: ({ importId }: typeof ChatImportDiscordHistoryPayload.Type) =>
    Effect.logWarning("Discord history start exhausted its attempts; the stall sweep restarts it", {
      importId,
    }),
});
