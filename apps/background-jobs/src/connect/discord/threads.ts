import type { ConnectChatChannelKind } from "@reintersect/database/generatedClient";
import type { DiscordError } from "@reintersect/effect/errors";
import type { DiscordDeliveryFailure } from "@reintersect/effect/services";
import type {
  DiscordChannelContext,
  DiscordConversation,
  DiscordDeliveryContext,
  DiscordMessageLocation,
} from "#connect/discord/types";
import { PrismaService } from "@reintersect/database";
import { DiscordRequestError } from "@reintersect/effect/errors";
import {
  classifyDiscordDeliveryFailure,
  DiscordConnect,
  isDiscordArchivedThread,
} from "@reintersect/effect/services";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, pipe, String } from "effect";
import { adoptChatThread } from "#connect/chat/placement";
import { discordThreadName } from "#connect/discord/names";
import {
  DISCORD_THREAD_AUTO_ARCHIVE_MINUTES,
  DiscordThreadLockedError,
} from "#connect/discord/types";
import { mapToTarget } from "#connect/replicas";

const FORUM_LIKE_KINDS: ReadonlyArray<ConnectChatChannelKind> = ["forum", "media"];

const REFUSED_KINDS: ReadonlyArray<DiscordDeliveryFailure["kind"]> = [
  "peerTerminal",
  "rowTerminal",
];

export const isForumLikeChannel = (kind: ConnectChatChannelKind | null) =>
  Option.exists(Option.fromNullable(kind), (present) => Array.contains(FORUM_LIKE_KINDS, present));

export const discordMessageChannelId = (
  { channelId, forumLike }: DiscordChannelContext,
  { chatMessageId, chatThreadId }: DiscordMessageLocation,
) =>
  Option.match(Option.fromNullable(chatThreadId), {
    onNone: () => channelId,
    onSome: (threadId) => (threadId === chatMessageId && !forumLike ? channelId : threadId),
  });

export const discordMessageThreadId = (
  context: DiscordChannelContext,
  location: DiscordMessageLocation,
) =>
  Option.liftPredicate(
    discordMessageChannelId(context, location),
    (channelId) => channelId !== context.channelId,
  );

const isArchivedThread = (error: unknown) =>
  error instanceof DiscordRequestError && isDiscordArchivedThread(error);

const isRefused = (error: DiscordError) =>
  Array.contains(REFUSED_KINDS, classifyDiscordDeliveryFailure(error).kind);

const unarchiveThread = Effect.fn("connect.discord.unarchiveThread")(function* (threadId: string) {
  const discord = yield* DiscordConnect;

  yield* discord
    .modifyThread({ threadId, archived: false })
    .pipe(Effect.catchIf(isRefused, () => Effect.fail(new DiscordThreadLockedError())));
});

export const withUnarchivedThread =
  (threadId: Option.Option<string>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.catchIf(isArchivedThread, (error) =>
        Option.match(threadId, {
          onNone: () => Effect.fail(error),
          onSome: (thread) => unarchiveThread(thread).pipe(Effect.zipRight(effect)),
        }),
      ),
    );

interface MemberThreadOptions {
  readonly rootObjectId: string;
  readonly targetPeerId: string;
}

const memberThread = Effect.fn("connect.discord.memberThread")(function* ({
  rootObjectId,
  targetPeerId,
}: MemberThreadOptions) {
  const db = yield* PrismaService;

  const first = yield* db.connectReplica.findFirst({
    where: { peerId: targetPeerId, chatThreadId: { not: null }, object: { rootObjectId } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { chatMessageId: true, chatThreadId: true },
  });

  return Option.flatMap(
    Option.filter(Option.fromNullable(first), (row) => row.chatThreadId === row.chatMessageId),
    ({ chatThreadId }) => Option.fromNullable(chatThreadId),
  );
});

export interface DiscordConversationOptions {
  readonly targetPeerId: string;
  readonly rootPostId: string;
  readonly repliesToId: string | null;
}

export const discordConversation = Effect.fn("connect.discord.conversation")(function* ({
  targetPeerId,
  rootPostId,
  repliesToId,
}: DiscordConversationOptions) {
  const db = yield* PrismaService;

  const root = yield* mapToTarget({
    sourceRow: { postId: rootPostId },
    targetPeerId,
    column: "chatAnchor",
  });

  if (Option.isNone(root)) return Option.none<DiscordConversation>();

  const parent = yield* Effect.transposeMapOption(Option.fromNullable(repliesToId), (commentId) =>
    mapToTarget({ sourceRow: { commentId }, targetPeerId, column: "chatAnchor" }),
  );

  if (Option.exists(parent, Option.isNone)) return Option.none<DiscordConversation>();

  const { objectId: rootObjectId, rowId: anchorId } = root.value;
  const anchor = yield* db.connectReplica.findUnique({
    where: { objectId_peerId: { objectId: rootObjectId, peerId: targetPeerId } },
    select: { chatThreadId: true },
  });
  const threadId = yield* Option.match(Option.fromNullable(anchor?.chatThreadId), {
    onSome: Effect.succeedSome,
    onNone: () => memberThread({ rootObjectId, targetPeerId }),
  });

  return Option.some<DiscordConversation>({
    rootObjectId,
    parentObjectId: Option.match(Option.flatten(parent), {
      onNone: () => rootObjectId,
      onSome: ({ objectId }) => objectId,
    }),
    anchorId,
    threadId,
  });
});

export const conversationThreadName = Effect.fn("connect.discord.conversationThreadName")(
  function* (rootPostId: string) {
    const db = yield* PrismaService;

    const post = yield* db.teamMessageBoardPost.findUnique({
      where: { id: rootPostId },
      select: { title: true, aiGeneratedTitle: true },
    });
    const plainTitle = yield* Effect.transposeMapOption(
      Option.fromNullable(post),
      ({ title, aiGeneratedTitle }) =>
        convertToPlainText("title", title).pipe(
          Effect.catchTag("ConvertToTextError", () => Effect.succeed("")),
          Effect.map((written) =>
            pipe(
              Option.liftPredicate(written, (text) => String.isNonEmpty(String.trim(text))),
              Option.orElse(() => Option.fromNullable(aiGeneratedTitle)),
              Option.getOrElse(() => ""),
            ),
          ),
        ),
    );

    return discordThreadName(Option.getOrElse(plainTitle, () => ""));
  },
);

export interface EnsureDiscordThreadOptions {
  readonly context: DiscordDeliveryContext;
  readonly conversation: Pick<DiscordConversation, "anchorId" | "threadId">;
  readonly rootPostId: string;
}

export const ensureDiscordThread = Effect.fn("connect.discord.ensureThread")(function* ({
  context,
  conversation,
  rootPostId,
}: EnsureDiscordThreadOptions) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  if (Option.isSome(conversation.threadId)) return conversation.threadId.value;
  if (context.forumLike) return conversation.anchorId;

  const name = yield* conversationThreadName(rootPostId);
  const threadId = yield* discord.startThreadFromMessage({
    channelId: context.channelId,
    messageId: conversation.anchorId,
    name,
    autoArchiveMinutes: DISCORD_THREAD_AUTO_ARCHIVE_MINUTES,
  });

  yield* db.$transaction(
    adoptChatThread({
      peerId: context.targetPeer.id,
      anchorMessageId: conversation.anchorId,
      threadId,
    }),
  );

  return threadId;
});
