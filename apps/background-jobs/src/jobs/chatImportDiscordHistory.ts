import { Effect } from "effect";
import { runDiscordHistory } from "#chatImport/discord/crawl/history";
import {
  ChatImportDiscordHistoryDefinition,
  type ChatImportDiscordHistoryPayload,
} from "#jobDefinitions/chatImportDiscordHistory";
import { implementJob } from "#lib/jobs/index";

export const ChatImportDiscordHistory = implementJob(ChatImportDiscordHistoryDefinition, {
  run: Effect.fn("ChatImportDiscordHistoryJob.run")(function* (payload) {
    yield* runDiscordHistory(payload);
  }),
  onFinalFailure: ({ importId }: typeof ChatImportDiscordHistoryPayload.Type) =>
    Effect.logWarning("Discord history start exhausted its attempts; the stall sweep restarts it", {
      importId,
    }),
});
