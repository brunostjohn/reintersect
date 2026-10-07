import type { ChatPlacementInput } from "#connect/chat/types";
import type {
  DiscordInboundBase,
  DiscordInboundContext,
  DiscordInboundMessage,
} from "#connect/discord/event";
import { PrismaService } from "@reintersect/database";
import { DiscordConnect } from "@reintersect/effect/services";
import { Effect, Option, pipe } from "effect";
import { validTitleDocument } from "#chatImport/promotionContent";
import { adoptChatThread } from "#connect/chat/placement";
import { renameCopies } from "#connect/chat/title";
import { optionalDiscordRead } from "#connect/discord/content";
import { loadDiscordEvent, storedThreadName } from "#connect/discord/event";
import { deliveredWithoutFollowUp, skipped } from "#connect/reintersect/mirror";
import { applyDelete } from "#connect/reintersect/retract";

const REPLY_REFERENCE_TYPE = 0;

export const NOTHING_RENAMED: ReadonlyArray<string> = [];

const threadCreateEventId = (threadId: string) => `d:thread_create:${threadId}`;

const validTitle = (name: string) =>
  Effect.map(Effect.option(validTitleDocument(name)), Option.as(name));

export const discordThreadName = Effect.fn("connect.discord.threadName")(function* (
  threadId: string,
) {
  const discord = yield* DiscordConnect;

  const stored = yield* loadDiscordEvent(threadCreateEventId(threadId));
  const name = yield* Option.match(Option.flatMap(stored, storedThreadName), {
    onSome: Effect.succeedSome,
    onNone: () =>
      optionalDiscordRead({ operation: "channel", read: discord.channel(threadId) }).pipe(
        Effect.map(Option.flatMap((thread) => thread.name)),
      ),
  });

  return yield* Effect.transposeMapOption(name, validTitle).pipe(Effect.map(Option.flatten));
});

const isMappedThread = Effect.fn("connect.discord.isMappedThread")(function* (
  peerId: string,
  threadId: string,
) {
  const db = yield* PrismaService;

  const mapped = yield* db.connectReplica.findFirst({
    where: { peerId, OR: [{ chatMessageId: threadId }, { chatThreadId: threadId }] },
    select: { id: true },
  });

  return mapped !== null;
});

export interface DiscordPlacementInputOptions {
  readonly base: DiscordInboundBase;
  readonly message: DiscordInboundMessage;
  readonly provisionalTitle: string;
}

export const discordPlacementInput = Effect.fn("connect.discord.placementInput")(function* ({
  base: { sourcePeer, discord },
  message: { wire, createdAt },
  provisionalTitle,
}: DiscordPlacementInputOptions) {
  const threadId = wire.channelId;
  const topLevel: ChatPlacementInput = {
    messageId: wire.id,
    createdAt,
    threadId: Option.none(),
    referenceId: pipe(
      wire.messageReference,
      Option.filter(({ type }) => type === REPLY_REFERENCE_TYPE),
      Option.flatMap(({ messageId }) => messageId),
    ),
    opens: Option.none(),
  };

  if (threadId === discord.channelId) return topLevel;

  const starter = discord.forumLike && wire.id === threadId;
  const opensThread = starter || !(yield* isMappedThread(sourcePeer.id, threadId));

  if (!opensThread) return { ...topLevel, threadId: Option.some(threadId) };

  const title = yield* discordThreadName(threadId);

  return {
    ...topLevel,
    opens: Option.some({ title: Option.getOrElse(title, () => provisionalTitle), threadId }),
  };
});

export const applyThreadStarted = Effect.fn("connect.discord.threadStarted")(function* (
  { sourcePeer, discord }: DiscordInboundContext,
  threadId: string,
) {
  const db = yield* PrismaService;

  const anchor = yield* db.connectReplica
    .findUnique({
      where: { peerId_chatMessageId: { peerId: sourcePeer.id, chatMessageId: threadId } },
      select: { object: { select: { originPeerId: true } } },
    })
    .pipe(Effect.map(Option.fromNullable));
  const echo = Option.exists(anchor, ({ object }) => object.originPeerId !== sourcePeer.id);

  if (discord.forumLike) return skipped(echo ? "echo" : "forum_post");
  if (Option.isNone(anchor)) return skipped("standalone_thread");

  const adopted = yield* adoptChatThread({
    peerId: sourcePeer.id,
    anchorMessageId: threadId,
    threadId,
  });

  return adopted ? deliveredWithoutFollowUp : skipped("already_adopted");
});

const threadConversation = Effect.fn("connect.discord.threadConversation")(function* (
  { sourcePeer, discord }: DiscordInboundBase,
  threadId: string,
) {
  const db = yield* PrismaService;

  const found = yield* db.connectReplica.findFirst({
    where: {
      peerId: sourcePeer.id,
      chatThreadId: threadId,
      object: { originPeerId: sourcePeer.id, kind: "post" },
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, objectId: true, chatMessageId: true, burstState: true },
  });

  return Option.filter(
    Option.fromNullable(found),
    ({ chatMessageId }) => discord.forumLike || chatMessageId !== threadId,
  );
});

export interface DiscordThreadRename {
  readonly threadId: string;
  readonly name: string;
}

export const applyThreadRenamed = Effect.fn("connect.discord.threadRenamed")(function* (
  context: DiscordInboundContext,
  { threadId, name }: DiscordThreadRename,
) {
  const unrenamed = (reason: string) => ({ mirror: skipped(reason), renamed: NOTHING_RENAMED });
  const conversation = yield* threadConversation(context, threadId);
  const anchor = Option.flatMap(conversation, (row) =>
    Option.map(Option.fromNullable(row.burstState), (burst) => ({
      replicaId: row.id,
      objectId: row.objectId,
      state: burst,
    })),
  );

  if (Option.isNone(anchor)) return unrenamed("not_mirrored");

  const { replicaId, objectId, state } = anchor.value;

  if (state.title === name) return unrenamed("unchanged");

  const document = yield* Effect.option(validTitleDocument(name));

  if (Option.isNone(document)) return unrenamed("invalid_title");

  const { outcome, renamed } = yield* renameCopies({
    objectId,
    anchor: { chatPeerId: context.sourcePeer.id, replicaId, state },
    title: { text: name, document: document.value },
  });

  return {
    mirror: outcome === "renamed" ? deliveredWithoutFollowUp : skipped(outcome),
    renamed,
  };
});

export const applyThreadDeleted = Effect.fn("connect.discord.threadDeleted")(function* (
  context: DiscordInboundContext,
  threadId: string,
) {
  const conversation = yield* threadConversation(context, threadId);
  const originRowId = Option.flatMap(conversation, ({ chatMessageId }) =>
    Option.fromNullable(chatMessageId),
  );

  return yield* Option.match(originRowId, {
    onNone: () => Effect.succeed(skipped("not_mirrored")),
    onSome: (sourceRowId) =>
      applyDelete({ ...context, delivery: { ...context.delivery, sourceRowId } }),
  });
});
