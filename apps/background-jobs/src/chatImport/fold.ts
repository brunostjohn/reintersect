import type { ChatImportFoldAnalyticsOutcome } from "@reintersect/effect/services";
import type { FoldRow, FoldSkipReason } from "#chatImport/foldPlan";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { openImportCircle } from "#chatImport/chat/circle";
import { isChatMode } from "#chatImport/chatMode";
import {
  FOLD_ANALYTICS_OUTCOMES,
  foldOutcome,
  planFold,
  TOP_LEVEL_KINDS,
} from "#chatImport/foldPlan";
import { foldChannel } from "#chatImport/foldWrite";
import { PERSON_SELECT } from "#chatImport/promotion";
import { importAnalyticsSession, loadActiveImport } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";

interface FoldEventOptions {
  readonly chatImport: ChatImportRow;
  readonly channelId: string;
  readonly outcome: ChatImportFoldAnalyticsOutcome;
  readonly replies: number;
  readonly botReplies: number;
}

export const captureFoldEvent = Effect.fn("chatImport.captureFoldEvent")(function* ({
  chatImport,
  channelId,
  outcome,
  replies,
  botReplies,
}: FoldEventOptions) {
  const session = yield* importAnalyticsSession(chatImport);

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("import_channel_folded", {
        import_id: chatImport.id,
        provider: chatImport.provider,
        replies,
        bot_replies: botReplies,
        outcome,
        $insert_id: `chat-import-channel-folded-${chatImport.id}-${channelId}`,
      }),
  });
});

interface FoldedFollowUpsOptions {
  readonly chatImport: ChatImportRow;
  readonly postId: string;
  readonly memberReplied: boolean;
}

const scheduleFoldedFollowUps = Effect.fn("chatImport.scheduleFoldedFollowUps")(function* ({
  chatImport,
  postId,
  memberReplied,
}: FoldedFollowUpsOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const importer = yield* Option.match(Option.fromNullable(chatImport.createdByMemberId), {
    onNone: () => Effect.succeed(null),
    onSome: (id) => db.member.findUnique({ where: { id }, select: { userId: true } }),
  });

  yield* scheduling.indexConversations([postId]);
  yield* scheduling.bindPost(postId);
  yield* Effect.forEach(Option.toArray(Option.fromNullable(importer)), ({ userId }) =>
    scheduling.summarizePost({ postId, userId }),
  );
  yield* Effect.when(scheduling.recomputeTopCommenters(postId), () => memberReplied);
});

interface MarkFoldSkippedOptions {
  readonly chatImport: ChatImportRow;
  readonly channel: { readonly id: string; readonly sourceChannelId: string };
  readonly reason: FoldSkipReason;
}

export const markFoldSkipped = Effect.fn("chatImport.markFoldSkipped")(function* ({
  chatImport,
  channel,
  reason,
}: MarkFoldSkippedOptions) {
  const db = yield* PrismaService;

  const claimed = yield* db.chatImportChannel.updateMany({
    where: { id: channel.id, foldedPostId: null, foldSkipReason: null },
    data: { foldSkipReason: reason },
  });

  yield* Effect.annotateCurrentSpan({ "slack_import.fold.skip_reason": reason });
  yield* captureFoldEvent({
    chatImport,
    channelId: channel.sourceChannelId,
    outcome: FOLD_ANALYTICS_OUTCOMES[reason],
    replies: 0,
    botReplies: 0,
  }).pipe(Effect.when(() => claimed.count > 0));
});

interface LoadFoldRowsOptions {
  readonly importId: string;
  readonly sourceChannelId: string;
}

const loadFoldRows = Effect.fn("chatImport.loadFoldRows")(function* ({
  importId,
  sourceChannelId,
}: LoadFoldRowsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.chatArchiveMessage.findMany({
    where: { importId, sourceChannelId, promotedAt: null, author: { isNot: null } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      sourceMessageId: true,
      sourceThreadId: true,
      replyToSourceMessageId: true,
      kind: true,
      createdAt: true,
      author: { select: PERSON_SELECT },
    },
  });

  return Array.filterMap(rows, ({ author, ...row }) =>
    Option.map(Option.fromNullable(author), (person): FoldRow => ({ ...row, author: person })),
  );
});

interface FoldSignalsOptions {
  readonly importId: string;
  readonly sourceChannelId: string;
}

export const loadFoldSignals = Effect.fn("chatImport.loadFoldSignals")(function* ({
  importId,
  sourceChannelId,
}: FoldSignalsOptions) {
  const db = yield* PrismaService;

  const topLevel = { importId, sourceChannelId, kind: { in: [...TOP_LEVEL_KINDS] } };
  const topLevelCount = yield* db.chatArchiveMessage.count({ where: topLevel });
  const human = yield* db.chatArchiveMessage.findFirst({
    where: { ...topLevel, author: { is: { isBot: false } } },
    select: { id: true },
  });
  const newest = yield* db.chatArchiveMessage.aggregate({
    where: { importId, sourceChannelId },
    _max: { createdAt: true },
  });

  return {
    topLevelCount,
    hasHumanTopLevel: human !== null,
    newestRowAt: Option.fromNullable(newest._max.createdAt),
  };
});

interface RunSlackChannelFoldOptions {
  readonly importId: string;
  readonly channelId: string;
}

export const runSlackChannelFold = Effect.fn("chatImport.runChannelFold")(function* ({
  importId,
  channelId,
}: RunSlackChannelFoldOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  yield* Effect.annotateCurrentSpan({ "slack_import.id": importId, sourceChannelId: channelId });
  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active)) return;

  const chatImport = active.value;
  const found = yield* db.chatImportChannel.findUnique({
    where: { importId_sourceChannelId: { importId, sourceChannelId: channelId } },
    select: {
      id: true,
      sourceChannelId: true,
      name: true,
      purpose: true,
      topic: true,
      isArchived: true,
      newestMessageAt: true,
      decision: true,
      foldedPostId: true,
      foldSkipReason: true,
      group: { select: { teamId: true } },
    },
  });
  const target = Option.flatMap(
    Option.filter(Option.fromNullable(found), ({ decision }) => decision === "fold"),
    (row) =>
      Option.map(Option.fromNullable(row.group?.teamId), (groupTeamId) => ({
        channel: row,
        teamId: groupTeamId,
      })),
  );

  if (Option.isNone(target)) return;

  const { channel, teamId } = target.value;
  const promote = scheduling.promote({ importId, teamId, restartKey: `fold-${channelId}` });

  if (channel.foldedPostId !== null) {
    yield* scheduleFoldedFollowUps({
      chatImport,
      postId: channel.foldedPostId,
      memberReplied: false,
    });
    return yield* promote;
  }

  if (channel.foldSkipReason !== null) return yield* promote;

  const chat = isChatMode(chatImport);
  const chatCircle = yield* Effect.if(chat, {
    onTrue: () => Effect.map(openImportCircle(teamId), Option.isSome),
    onFalse: () => Effect.succeed(false),
  });

  if (chatCircle) return yield* promote;

  const promotedBefore = yield* db.chatArchiveMessage.count({
    where: { importId, sourceChannelId: channelId, promotedAt: { not: null } },
  });

  if (promotedBefore > 0) return yield* promote;

  const signals = yield* loadFoldSignals({ importId, sourceChannelId: channelId });
  const outsideWindow =
    chat &&
    Option.exists(
      Option.all([Option.fromNullable(chatImport.windowStartAt), signals.newestRowAt]),
      ([windowStartAt, newestRowAt]) => newestRowAt < windowStartAt,
    );

  if (outsideWindow) {
    yield* markFoldSkipped({ chatImport, channel, reason: "noMessages" });
    return yield* promote;
  }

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
    return yield* promote;
  }

  const plan = planFold(yield* loadFoldRows({ importId, sourceChannelId: channelId }));

  if (Option.isNone(plan)) {
    yield* markFoldSkipped({ chatImport, channel, reason: "noMessages" });
    return yield* promote;
  }

  const settledElsewhere = db.chatImportChannel
    .count({
      where: {
        id: channel.id,
        OR: [{ foldedPostId: { not: null } }, { foldSkipReason: { not: null } }],
      },
    })
    .pipe(Effect.map((settled) => settled > 0));
  const noneIfSettledElsewhere = <E>(error: E) =>
    Effect.if(settledElsewhere, {
      onTrue: () => Effect.succeedNone,
      onFalse: () => Effect.fail(error),
    });
  const folded = yield* foldChannel({
    importId,
    teamId,
    channel,
    plan: plan.value,
    materialize: chat,
  }).pipe(
    Effect.asSome,
    Effect.catchTags({
      SlackChannelFoldConflict: noneIfSettledElsewhere,
      PrismaUniqueConstraintError: noneIfSettledElsewhere,
      SlackChannelFoldInvalidContent: () =>
        markFoldSkipped({ chatImport, channel, reason: "noMessages" }).pipe(
          Effect.as(Option.none()),
        ),
    }),
  );

  yield* Effect.annotateCurrentSpan({ "slack_import.fold.folded": Option.isSome(folded) });
  yield* Option.match(folded, {
    onNone: () => Effect.void,
    onSome: ({ postId, replies, botReplies, memberReplied }) =>
      Effect.gen(function* () {
        yield* scheduleFoldedFollowUps({ chatImport, postId, memberReplied });
        yield* captureFoldEvent({
          chatImport,
          channelId,
          outcome: "folded",
          replies,
          botReplies,
        });
      }),
  });
  yield* promote;
});

export const releaseFailedFold = Effect.fn("chatImport.releaseFailedFold")(function* ({
  importId,
  channelId,
}: RunSlackChannelFoldOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const channel = yield* db.chatImportChannel.findUnique({
    where: { importId_sourceChannelId: { importId, sourceChannelId: channelId } },
    select: { id: true, group: { select: { teamId: true } } },
  });
  const released = yield* db.chatImportChannel.updateMany({
    where: {
      importId,
      sourceChannelId: channelId,
      decision: "fold",
      foldedPostId: null,
      foldSkipReason: null,
    },
    data: { decision: "keep" },
  });

  yield* Effect.logWarning("A Slack channel fold failed and stays ordinary content", {
    importId,
    sourceChannelId: channelId,
  });
  yield* Effect.forEach(Option.toArray(Option.fromNullable(channel?.group?.teamId)), (teamId) =>
    scheduling.promote({ importId, teamId, restartKey: `fold-${channelId}` }),
  ).pipe(Effect.when(() => released.count > 0));
});
