import type { DiscordChannelKind } from "#chatImport/discord/crawl/types";
import type { ChatImportRow, ChatImportTrackStatus } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Option } from "effect";
import { DISCORD_HISTORY_GATE_WAIT } from "#chatImport/discord/crawl/constants";
import { placedDiscordChannels } from "#chatImport/discord/crawl/context";
import { placedChannelsWhere } from "#chatImport/discord/crawl/progress";
import { hasMessagesPhase } from "#chatImport/discord/crawl/threadList";
import { isDiscordBotImport } from "#chatImport/discord/lifecycle/bot";
import { fixMessagesWindow } from "#chatImport/exportArchive";
import { startFileTrickle } from "#chatImport/fileTrickle";
import {
  beginMessagesTrack,
  completeMessagesIfDone,
  messagesGate,
} from "#chatImport/messagesTrack";
import { loadActiveImport } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";

const HISTORY_OPEN: ReadonlyArray<ChatImportTrackStatus> = ["idle", "queued", "running"];

const historyGate = (row: ChatImportRow) =>
  Array.contains(HISTORY_OPEN, row.messagesStatus) ? messagesGate(row) : ("stop" as const);

const firstPhase = (kind: DiscordChannelKind) =>
  hasMessagesPhase(kind) ? ("messages" as const) : ("threads" as const);

const restartOption = (restartKey: string | undefined) =>
  restartKey === undefined ? {} : { restartKey };

interface RunDiscordHistoryOptions {
  readonly importId: string;
  readonly restartKey?: string;
}

export const runDiscordHistory = Effect.fn("chatImport.discord.history")(function* ({
  importId,
  restartKey,
}: RunDiscordHistoryOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const active = Option.filter(yield* loadActiveImport(importId), isDiscordBotImport);

  if (Option.isNone(active)) return;

  const imported = active.value;
  const gate = historyGate(imported);

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.discord.history_gate": gate,
    "chat_import.discord.history_restart": restartKey !== undefined,
  });

  if (gate === "stop") return;

  if (gate !== "proceed") {
    return yield* scheduling.discordHistory({
      importId,
      ...restartOption(restartKey),
      delayMs: Duration.toMillis(DISCORD_HISTORY_GATE_WAIT),
    });
  }

  const running = imported.messagesStatus === "running";

  if (running && restartKey === undefined) return;

  const started = yield* beginMessagesTrack(importId);

  if (!(started || running)) return;

  const placed = yield* placedDiscordChannels(importId);
  const crawl = started ? placed : Array.filter(placed, ({ crawled }) => !crawled);

  yield* db.chatImportChannel.updateMany({
    where: {
      ...placedChannelsWhere(importId),
      sourceChannelId: { in: Array.map(crawl, ({ sourceChannelId }) => sourceChannelId) },
    },
    data: { historyCrawledAt: null },
  });
  yield* db.chatImport.update({
    where: { id: importId },
    data: {
      historyChannelsTotal: placed.length,
      historyChannelsDone: placed.length - crawl.length,
    },
  });
  yield* fixMessagesWindow({ imported, uploadedAt: null });
  yield* startFileTrickle(importId);
  yield* Effect.forEach(
    crawl,
    ({ sourceChannelId, kind }) =>
      scheduling.discordCrawlChannel({
        importId,
        channelId: sourceChannelId,
        phase: firstPhase(kind),
        ...restartOption(restartKey),
      }),
    { discard: true },
  );
  yield* completeMessagesIfDone(importId).pipe(
    Effect.when(() => !Array.isNonEmptyReadonlyArray(crawl)),
  );
});
