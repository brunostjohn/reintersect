import type { FoldBotMessage } from "@reintersect/chat-import/fold";
import type { DiscordMessage } from "@reintersect/discord-export";
import { FOLD_BOT_REPLY_CAP, selectBotTimeline } from "@reintersect/chat-import/fold";
import { PrismaService } from "@reintersect/database";
import { classifyDiscordMessage } from "@reintersect/discord-export";
import { Array, Effect, HashSet, pipe, String } from "effect";

const isBotMessage = (message: DiscordMessage) => classifyDiscordMessage(message) === "bot";

const toFoldBotMessage = (message: DiscordMessage): FoldBotMessage => ({
  sourceMessageId: message.id,
  createdAtMs: message.timestampMs,
  botName: message.author.displayName || message.author.username,
  text: pipe(
    message.embeds,
    Array.flatMap(({ title, description }) => [title ?? "", description ?? ""]),
    Array.prepend(message.content),
    Array.filter(String.isNonEmpty),
    Array.join("\n"),
  ),
});

const keepFoldBotTimeline = (messages: ReadonlyArray<DiscordMessage>, cap = FOLD_BOT_REPLY_CAP) => {
  const kept = pipe(
    Array.filter(messages, isBotMessage),
    Array.map(toFoldBotMessage),
    (bots) => selectBotTimeline(bots, cap),
    Array.map(({ sourceMessageId }) => sourceMessageId),
    HashSet.fromIterable,
  );

  return Array.filter(
    messages,
    (message) => !isBotMessage(message) || HashSet.has(kept, message.id),
  );
};

interface MessageUnit {
  readonly messages: ReadonlyArray<DiscordMessage>;
}

export const keepUnitsFoldBotTimeline = <Unit extends MessageUnit>(units: ReadonlyArray<Unit>) => {
  const kept = pipe(
    keepFoldBotTimeline(Array.flatMap(units, ({ messages }) => messages)),
    Array.map(({ id }) => id),
    HashSet.fromIterable,
  );

  return Array.map(units, (unit) => ({
    ...unit,
    messages: Array.filter(unit.messages, ({ id }) => HashSet.has(kept, id)),
  }));
};

interface KeepCrawledFoldBotTimelineOptions {
  readonly importId: string;
  readonly sourceChannelId: string;
  readonly messages: ReadonlyArray<DiscordMessage>;
}

export const keepCrawledFoldBotTimeline = Effect.fn("chatImport.discord.keepFoldBotTimeline")(
  function* ({ importId, sourceChannelId, messages }: KeepCrawledFoldBotTimelineOptions) {
    const db = yield* PrismaService;

    const keptBefore = yield* db.chatArchiveMessage.count({
      where: {
        importId,
        sourceChannelId,
        author: { is: { isBot: true } },
        sourceMessageId: { notIn: Array.map(messages, ({ id }) => id) },
      },
    });
    const kept = keepFoldBotTimeline(messages, Math.max(0, FOLD_BOT_REPLY_CAP - keptBefore));

    yield* Effect.annotateCurrentSpan({
      "chat_import.discord.fold_bots_before": keptBefore,
      "chat_import.discord.fold_bots_dropped": messages.length - kept.length,
    });

    return kept;
  },
);
