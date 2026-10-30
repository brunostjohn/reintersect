import type { ChatCircleTarget } from "#chatImport/chat/types";
import type { ChatImportRow, ChatImportTrackStatus } from "#chatImport/types";
import type { CircleScope } from "#circleChat/types";
import { foldedTitleText } from "@reintersect/chat-import/fold";
import { newConversationRef } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { CIRCLE_CHAT_PLACEMENT_LIMIT } from "@reintersect/zero/mutations";
import { Array, Effect, Option, Schema } from "effect";
import { importedConversationRequestKey } from "#chatImport/chat/ids";
import { indexImportedConversations } from "#chatImport/chat/search";
import { captureFoldEvent, loadFoldSignals, markFoldSkipped } from "#chatImport/fold";
import { foldOutcome } from "#chatImport/foldPlan";
import { settleImportedCard } from "#chatImport/structure/cards";
import { structuringCtx } from "#circleChat/place/actor";
import { applyPlacements, machinePostId } from "#circleChat/place/apply";

export const THREADS_PER_STEP = 20;

const CONVERSATION_KEY = "imported";

const SETTLED_FILES_TRACK: ReadonlyArray<ChatImportTrackStatus> = [
  "completed",
  "skipped",
  "failed",
];

const ThreadUnits = Schema.Array(
  Schema.Struct({ sourceChannelId: Schema.String, sourceThreadId: Schema.String }),
);

export interface ThreadCursor {
  readonly sourceChannelId: string;
  readonly sourceThreadId: string;
}

export const threadRequestKey = (target: ChatCircleTarget, unit: ThreadCursor) =>
  importedConversationRequestKey({
    scope: target.scope,
    teamId: target.teamId,
    sourceChannelId: unit.sourceChannelId,
    conversation: `thread:${unit.sourceThreadId}`,
  });

export const foldRequestKey = (target: ChatCircleTarget, sourceChannelId: string) =>
  importedConversationRequestKey({
    scope: target.scope,
    teamId: target.teamId,
    sourceChannelId,
    conversation: "fold",
  });

export const importedConversationPostId = (requestKey: string) =>
  machinePostId(requestKey, CONVERSATION_KEY);

interface FileImportedConversationOptions {
  readonly circle: CircleScope;
  readonly requestKey: string;
  readonly title: string;
  readonly commentIds: ReadonlyArray<string>;
}

export const fileImportedConversation = Effect.fn("chatImport.chat.fileConversation")(function* ({
  circle,
  requestKey,
  title,
  commentIds,
}: FileImportedConversationOptions) {
  const ctx = yield* structuringCtx({ circle, targets: [] });
  const conversation = newConversationRef(CONVERSATION_KEY);
  const applied = yield* Effect.forEach(
    Array.chunksOf(commentIds, CIRCLE_CHAT_PLACEMENT_LIMIT),
    (chunk) =>
      applyPlacements({
        teamId: circle.teamId,
        requestKey,
        moves: Array.map(chunk, (messageId) => ({ messageId, conversation })),
        titleHints: new Map([[CONVERSATION_KEY, title]]),
        ctx,
      }),
  );

  const postId = Array.findFirst(
    Array.flatMap(applied, ({ messages }) => messages),
    ({ toPostId }) => toPostId !== null,
  ).pipe(Option.flatMap(({ toPostId }) => Option.fromNullable(toPostId)));

  yield* Effect.transposeMapOption(postId, (id) =>
    settleImportedCard({ circle, postId: id, requestKey: `${requestKey}:settle`, refresh: false }),
  );

  return {
    postId,
    filed: Array.flatMap(applied, ({ messages }) =>
      Array.filter(messages, ({ outcome }) => outcome === "applied"),
    ).length,
  };
});

interface LoadThreadUnitsOptions {
  readonly target: ChatCircleTarget;
  readonly after: Option.Option<ThreadCursor>;
}

const loadThreadUnits = Effect.fn("chatImport.chat.loadThreadUnits")(function* ({
  target,
  after,
}: LoadThreadUnitsOptions) {
  const db = yield* PrismaService;

  const cursor = Option.match(after, {
    onNone: () => Prisma.empty,
    onSome: ({ sourceChannelId, sourceThreadId }) =>
      Prisma.sql`AND (m."sourceChannelId", m."sourceThreadId") > (${sourceChannelId}, ${sourceThreadId})`,
  });
  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT m."sourceChannelId" AS "sourceChannelId", m."sourceThreadId" AS "sourceThreadId"
    FROM "ChatArchiveMessage" AS m
    WHERE m."importId" = ${target.importId}
      AND m."teamId" = ${target.teamId}
      AND m."sourceThreadId" IS NOT NULL
      AND m."commentId" IS NOT NULL
      ${cursor}
    GROUP BY m."sourceChannelId", m."sourceThreadId"
    HAVING bool_or(m."provider" = 'discord' OR m."kind" IN ('threadReply', 'broadcast'))
    ORDER BY m."sourceChannelId", m."sourceThreadId"
    LIMIT ${THREADS_PER_STEP}
  `);

  return yield* Schema.decodeUnknown(ThreadUnits)(rows).pipe(Effect.orDie);
});

const NOT_FILED = { filed: 0, postId: Option.none<string>() };

interface FileThreadOptions {
  readonly target: ChatCircleTarget;
  readonly circle: CircleScope;
  readonly unit: ThreadCursor;
}

export const fileThread = Effect.fn("chatImport.chat.fileThread")(function* ({
  target,
  circle,
  unit,
}: FileThreadOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.chatArchiveMessage.findMany({
    where: {
      importId: target.importId,
      teamId: target.teamId,
      sourceChannelId: unit.sourceChannelId,
      sourceThreadId: unit.sourceThreadId,
      commentId: { not: null },
      comment: { postId: null, filing: "machine" },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { commentId: true, threadTitle: true, plainText: true },
  });
  const commentIds = Array.filterMap(rows, ({ commentId }) => Option.fromNullable(commentId));

  if (!Array.isNonEmptyReadonlyArray(commentIds)) return NOT_FILED;

  const title = Option.getOrElse(
    Array.findFirst(rows, ({ threadTitle }) => Option.fromNullable(threadTitle)),
    () => "",
  );

  return yield* fileImportedConversation({
    circle,
    requestKey: threadRequestKey(target, unit),
    title,
    commentIds,
  });
});

export interface FileThreadsStepOptions {
  readonly target: ChatCircleTarget;
  readonly circle: CircleScope;
  readonly after: Option.Option<ThreadCursor>;
}

export const fileThreadsStep = Effect.fn("chatImport.chat.fileThreadsStep")(function* ({
  target,
  circle,
  after,
}: FileThreadsStepOptions) {
  const units = yield* loadThreadUnits({ target, after });
  const threads = yield* Effect.forEach(units, (unit) => fileThread({ target, circle, unit }));
  const filed = Array.map(threads, (thread) => thread.filed);

  yield* indexImportedConversations(Array.getSomes(Array.map(threads, ({ postId }) => postId)));
  yield* Effect.annotateCurrentSpan({
    "chat_import.chat.threads": units.length,
    "chat_import.chat.thread_messages": Array.reduce(filed, 0, (total, count) => total + count),
  });

  return {
    conversations: Array.filter(filed, (count) => count > 0).length,
    nextCursor: Option.filter(Array.last(units), () => units.length === THREADS_PER_STEP),
  };
});

export interface FoldChatChannel {
  readonly id: string;
  readonly sourceChannelId: string;
  readonly name: string;
  readonly purpose: string;
  readonly isArchived: boolean;
  readonly newestMessageAt: Date | null;
  readonly foldedPostId: string | null;
}

interface FoldAwaitsFilesOptions {
  readonly chatImport: ChatImportRow;
  readonly target: ChatCircleTarget;
  readonly sourceChannelId: string;
}

const foldAwaitsFiles = Effect.fn("chatImport.chat.foldAwaitsFiles")(function* ({
  chatImport,
  target,
  sourceChannelId,
}: FoldAwaitsFilesOptions) {
  const db = yield* PrismaService;

  if (Array.contains(SETTLED_FILES_TRACK, chatImport.filesStatus)) return false;

  const waiting = yield* db.chatArchiveMessage.findFirst({
    where: {
      importId: target.importId,
      teamId: target.teamId,
      sourceChannelId,
      materializedAt: null,
      promotedAt: null,
      author: { isNot: null },
      files: { some: { status: { in: ["pending", "downloading"] } } },
    },
    select: { id: true },
  });

  yield* Effect.annotateCurrentSpan({ "chat_import.chat.fold_awaits_files": waiting !== null });

  return waiting !== null;
});

interface FoldIntoChatOptions {
  readonly chatImport: ChatImportRow;
  readonly target: ChatCircleTarget;
  readonly circle: CircleScope;
  readonly channel: FoldChatChannel;
}

export const foldIntoChat = Effect.fn("chatImport.chat.foldIntoChat")(function* ({
  chatImport,
  target,
  circle,
  channel,
}: FoldIntoChatOptions) {
  const db = yield* PrismaService;

  if (channel.foldedPostId !== null) return false;

  const signals = yield* loadFoldSignals({
    importId: target.importId,
    sourceChannelId: channel.sourceChannelId,
  });
  const skip = foldOutcome({
    isArchived: channel.isArchived,
    newestMessageAtMs: Option.map(
      Option.orElse(Option.fromNullable(channel.newestMessageAt), () => signals.newestRowAt),
      (date) => date.getTime(),
    ),
    exportNewestMs: Option.map(Option.fromNullable(chatImport.windowEndAt), (date) =>
      date.getTime(),
    ),
    hasHumanTopLevel: signals.hasHumanTopLevel,
    topLevelCount: signals.topLevelCount,
  });

  if (Option.isSome(skip)) {
    yield* markFoldSkipped({ chatImport, channel, reason: skip.value });

    return false;
  }

  const rows = yield* db.chatArchiveMessage.findMany({
    where: {
      importId: target.importId,
      teamId: target.teamId,
      sourceChannelId: channel.sourceChannelId,
      commentId: { not: null },
      comment: { postId: null, filing: "machine" },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { commentId: true, author: { select: { isBot: true } } },
  });
  const commentIds = Array.filterMap(rows, ({ commentId }) => Option.fromNullable(commentId));

  if (!Array.isNonEmptyReadonlyArray(commentIds)) {
    const awaiting = yield* foldAwaitsFiles({
      chatImport,
      target,
      sourceChannelId: channel.sourceChannelId,
    });

    yield* markFoldSkipped({ chatImport, channel, reason: "noMessages" }).pipe(
      Effect.unless(() => awaiting),
    );

    return false;
  }

  const { postId, filed } = yield* fileImportedConversation({
    circle,
    requestKey: foldRequestKey(target, channel.sourceChannelId),
    title: foldedTitleText({ name: channel.name, purpose: channel.purpose }),
    commentIds,
  });

  if (Option.isNone(postId)) {
    yield* markFoldSkipped({ chatImport, channel, reason: "noMessages" });

    return false;
  }

  const claimed = yield* db.chatImportChannel.updateMany({
    where: { id: channel.id, foldedPostId: null, foldSkipReason: null },
    data: { foldedPostId: postId.value },
  });

  if (claimed.count === 0) return false;

  yield* indexImportedConversations([postId.value]);

  const botReplies = Array.filter(rows, ({ author }) => author?.isBot === true).length;

  yield* db.chatImport.update({
    where: { id: target.importId },
    data: { channelsFolded: { increment: 1 } },
  });
  yield* captureFoldEvent({
    chatImport,
    channelId: channel.sourceChannelId,
    outcome: "folded",
    replies: Math.max(0, filed - 1 - botReplies),
    botReplies,
  });

  return true;
});

interface SkipStaleFoldOptions {
  readonly chatImport: ChatImportRow;
  readonly channel: Pick<FoldChatChannel, "id" | "sourceChannelId">;
}

export const skipStaleFold = ({ chatImport, channel }: SkipStaleFoldOptions) =>
  markFoldSkipped({ chatImport, channel, reason: "noMessages" });
