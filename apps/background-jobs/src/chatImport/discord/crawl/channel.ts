import type { DiscordCrawlContext, DiscordCrawlCursor } from "#chatImport/discord/crawl/types";
import type { ChatImportFailureCode } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Match, Option } from "effect";
import { DISCORD_CRAWL_RATE_LIMIT_WAIT } from "#chatImport/discord/crawl/constants";
import { loadDiscordCrawlContext } from "#chatImport/discord/crawl/context";
import { finishDiscordChannel } from "#chatImport/discord/crawl/finish";
import { crawlChannelMessages, crawlChannelThreads } from "#chatImport/discord/crawl/phases";
import { DiscordCrawlStep } from "#chatImport/discord/crawl/step";
import { isMissingAccess } from "#chatImport/discord/crawl/threadMessages";
import { isDiscordBotImport } from "#chatImport/discord/lifecycle/bot";
import { failImport, loadActiveImport } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";

const RATE_LIMIT_WAIT_MS = Duration.toMillis(DISCORD_CRAWL_RATE_LIMIT_WAIT);

const failHistory = (importId: string, code: ChatImportFailureCode) =>
  failImport({ importId, stage: "messages", code, track: "messages" }).pipe(
    Effect.as(Option.none<DiscordCrawlContext>()),
  );

const loadContext = Effect.fn("chatImport.discord.loadChannelContext")(function* (
  cursor: DiscordCrawlCursor,
) {
  const active = yield* loadActiveImport(cursor.importId);
  const imported = Option.filter(
    active,
    (row) => isDiscordBotImport(row) && row.messagesStatus === "running",
  );

  if (Option.isNone(imported)) return Option.none<DiscordCrawlContext>();

  const guildId = Option.fromNullable(imported.value.sourceWorkspaceId);

  if (Option.isNone(guildId)) return yield* failHistory(cursor.importId, "internal");

  return yield* loadDiscordCrawlContext({ imported: imported.value, guildId: guildId.value }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("DiscordRequestError", (error) =>
      Effect.if(isMissingAccess(error), {
        onTrue: () => failHistory(cursor.importId, "botRemoved"),
        onFalse: () => Effect.fail(error),
      }),
    ),
  );
});

const crawlStep = (context: DiscordCrawlContext, cursor: DiscordCrawlCursor) =>
  Option.match(
    Array.findFirst(
      context.channels,
      (channel) => channel.sourceChannelId === cursor.channelId && !channel.crawled,
    ),
    {
      onNone: () => Effect.succeed<DiscordCrawlStep>(DiscordCrawlStep.Done()),
      onSome: (channel) =>
        Match.value(cursor.phase).pipe(
          Match.when("messages", () => crawlChannelMessages({ context, channel, cursor })),
          Match.when("threads", () => crawlChannelThreads({ context, channel, cursor })),
          Match.exhaustive,
        ),
    },
  );

const crawlOnce = Effect.fn("chatImport.discord.crawlOnce")(function* (cursor: DiscordCrawlCursor) {
  const db = yield* PrismaService;

  const context = yield* loadContext(cursor);

  if (Option.isNone(context)) return Option.none<DiscordCrawlStep>();

  const now = yield* Clock.currentTimeMillis;

  yield* db.chatImport.updateMany({
    where: { id: cursor.importId, status: "active" },
    data: { updatedAt: new Date(now) },
  });

  return Option.some<DiscordCrawlStep>(yield* crawlStep(context.value, cursor));
});

export const runDiscordCrawlChannel = Effect.fn("chatImport.discord.crawlChannel")(function* (
  cursor: DiscordCrawlCursor,
) {
  const scheduling = yield* ChatImportScheduling;

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": cursor.importId,
    "chat_import.discord.channel_id": cursor.channelId,
    "chat_import.discord.phase": cursor.phase,
  });

  const step = yield* crawlOnce(cursor).pipe(
    Effect.catchTags({
      DiscordRequestError: (error) =>
        Match.value(error).pipe(
          Match.when({ reason: "rateLimited" }, () =>
            Effect.succeed(Option.some<DiscordCrawlStep>(DiscordCrawlStep.Wait())),
          ),
          Match.when(isMissingAccess, () =>
            Effect.succeed(Option.some<DiscordCrawlStep>(DiscordCrawlStep.Done())),
          ),
          Match.orElse(() => Effect.fail(error)),
        ),
      DiscordNotConfiguredError: () =>
        failImport({
          importId: cursor.importId,
          stage: "messages",
          code: "providerUnavailable",
          track: "messages",
        }).pipe(Effect.as(Option.none<DiscordCrawlStep>())),
    }),
  );

  if (Option.isNone(step)) return;

  yield* DiscordCrawlStep.$match(step.value, {
    Next: ({ cursor: next }) => scheduling.discordCrawlChannel(next),
    Wait: () => scheduling.discordCrawlChannel({ ...cursor, delayMs: RATE_LIMIT_WAIT_MS }),
    Done: () =>
      finishDiscordChannel({
        importId: cursor.importId,
        channelId: cursor.channelId,
        failed: false,
      }),
  });
});
