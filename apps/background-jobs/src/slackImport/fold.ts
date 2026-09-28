import type { SlackImportFoldAnalyticsOutcome } from "@reintersect/effect/services";
import type { FoldRow, FoldSkipReason } from "#slackImport/foldPlan";
import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import {
  FOLD_ANALYTICS_OUTCOMES,
  foldOutcome,
  planFold,
  TOP_LEVEL_KINDS,
} from "#slackImport/foldPlan";
import { foldChannel } from "#slackImport/foldWrite";
import { PERSON_SELECT } from "#slackImport/promotion";
import { importAnalyticsSession, loadActiveImport } from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";

interface FoldEventOptions {
  readonly slackImport: SlackImportRow;
  readonly channelId: string;
  readonly outcome: SlackImportFoldAnalyticsOutcome;
  readonly replies: number;
  readonly botReplies: number;
}

export const captureFoldEvent = Effect.fn("slackImport.captureFoldEvent")(function* ({
  slackImport,
  channelId,
  outcome,
  replies,
  botReplies,
}: FoldEventOptions) {
  const session = yield* importAnalyticsSession(slackImport);

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("slack_import_channel_folded", {
        import_id: slackImport.id,
        replies,
        bot_replies: botReplies,
        outcome,
        $insert_id: `slack-import-channel-folded-${slackImport.id}-${channelId}`,
      }),
  });
});

interface FoldedFollowUpsOptions {
  readonly slackImport: SlackImportRow;
  readonly postId: string;
  readonly memberReplied: boolean;
}

const scheduleFoldedFollowUps = Effect.fn("slackImport.scheduleFoldedFollowUps")(function* ({
  slackImport,
  postId,
  memberReplied,
}: FoldedFollowUpsOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const importer = yield* Option.match(Option.fromNullable(slackImport.createdByMemberId), {
    onNone: () => Effect.succeed(null),
    onSome: (id) => db.member.findUnique({ where: { id }, select: { userId: true } }),
  });

  yield* scheduling.indexConversations([postId]);
  yield* Effect.forEach(Option.toArray(Option.fromNullable(importer)), ({ userId }) =>
    scheduling.summarizePost({ postId, userId }),
  );
  yield* Effect.when(scheduling.recomputeTopCommenters(postId), () => memberReplied);
});

interface MarkFoldSkippedOptions {
  readonly slackImport: SlackImportRow;
  readonly channel: { readonly id: string; readonly slackChannelId: string };
  readonly reason: FoldSkipReason;
}

const markFoldSkipped = Effect.fn("slackImport.markFoldSkipped")(function* ({
  slackImport,
  channel,
  reason,
}: MarkFoldSkippedOptions) {
  const db = yield* PrismaService;

  const claimed = yield* db.slackImportChannel.updateMany({
    where: { id: channel.id, foldedPostId: null, foldSkipReason: null },
    data: { foldSkipReason: reason },
  });

  yield* Effect.annotateCurrentSpan({ "slack_import.fold.skip_reason": reason });
  yield* captureFoldEvent({
    slackImport,
    channelId: channel.slackChannelId,
    outcome: FOLD_ANALYTICS_OUTCOMES[reason],
    replies: 0,
    botReplies: 0,
  }).pipe(Effect.when(() => claimed.count > 0));
});

interface LoadFoldRowsOptions {
  readonly importId: string;
  readonly slackChannelId: string;
}

const loadFoldRows = Effect.fn("slackImport.loadFoldRows")(function* ({
  importId,
  slackChannelId,
}: LoadFoldRowsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.slackArchiveMessage.findMany({
    where: { importId, slackChannelId, promotedAt: null, author: { isNot: null } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      ts: true,
      threadTs: true,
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
  readonly slackChannelId: string;
}

const loadFoldSignals = Effect.fn("slackImport.loadFoldSignals")(function* ({
  importId,
  slackChannelId,
}: FoldSignalsOptions) {
  const db = yield* PrismaService;

  const topLevel = { importId, slackChannelId, kind: { in: [...TOP_LEVEL_KINDS] } };
  const topLevelCount = yield* db.slackArchiveMessage.count({ where: topLevel });
  const human = yield* db.slackArchiveMessage.findFirst({
    where: { ...topLevel, author: { is: { isBot: false } } },
    select: { id: true },
  });
  const newest = yield* db.slackArchiveMessage.aggregate({
    where: { importId, slackChannelId },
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

export const runSlackChannelFold = Effect.fn("slackImport.runChannelFold")(function* ({
  importId,
  channelId,
}: RunSlackChannelFoldOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  yield* Effect.annotateCurrentSpan({ "slack_import.id": importId, slackChannelId: channelId });
  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active)) return;

  const slackImport = active.value;
  const found = yield* db.slackImportChannel.findUnique({
    where: { importId_slackChannelId: { importId, slackChannelId: channelId } },
    select: {
      id: true,
      slackChannelId: true,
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
      slackImport,
      postId: channel.foldedPostId,
      memberReplied: false,
    });
    return yield* promote;
  }

  if (channel.foldSkipReason !== null) return yield* promote;

  const promotedBefore = yield* db.slackArchiveMessage.count({
    where: { importId, slackChannelId: channelId, promotedAt: { not: null } },
  });

  if (promotedBefore > 0) return yield* promote;

  const signals = yield* loadFoldSignals({ importId, slackChannelId: channelId });
  const skip = foldOutcome({
    isArchived: channel.isArchived,
    newestMessageAtMs: Option.map(
      Option.orElse(Option.fromNullable(channel.newestMessageAt), () => signals.newestRowAt),
      (date) => date.getTime(),
    ),
    exportNewestMs: Option.map(Option.fromNullable(slackImport.windowEndAt), (date) =>
      date.getTime(),
    ),
    hasHumanTopLevel: signals.hasHumanTopLevel,
    topLevelCount: signals.topLevelCount,
  });

  if (Option.isSome(skip)) {
    yield* markFoldSkipped({ slackImport, channel, reason: skip.value });
    return yield* promote;
  }

  const plan = planFold(yield* loadFoldRows({ importId, slackChannelId: channelId }));

  if (Option.isNone(plan)) {
    yield* markFoldSkipped({ slackImport, channel, reason: "noMessages" });
    return yield* promote;
  }

  const settledElsewhere = db.slackImportChannel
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
  const folded = yield* foldChannel({ importId, teamId, channel, plan: plan.value }).pipe(
    Effect.asSome,
    Effect.catchTags({
      SlackChannelFoldConflict: noneIfSettledElsewhere,
      PrismaUniqueConstraintError: noneIfSettledElsewhere,
      SlackChannelFoldInvalidContent: () =>
        markFoldSkipped({ slackImport, channel, reason: "noMessages" }).pipe(
          Effect.as(Option.none()),
        ),
    }),
  );

  yield* Effect.annotateCurrentSpan({ "slack_import.fold.folded": Option.isSome(folded) });
  yield* Option.match(folded, {
    onNone: () => Effect.void,
    onSome: ({ postId, replies, botReplies, memberReplied }) =>
      Effect.gen(function* () {
        yield* scheduleFoldedFollowUps({ slackImport, postId, memberReplied });
        yield* captureFoldEvent({
          slackImport,
          channelId,
          outcome: "folded",
          replies,
          botReplies,
        });
      }),
  });
  yield* promote;
});

export const releaseFailedFold = Effect.fn("slackImport.releaseFailedFold")(function* ({
  importId,
  channelId,
}: RunSlackChannelFoldOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const channel = yield* db.slackImportChannel.findUnique({
    where: { importId_slackChannelId: { importId, slackChannelId: channelId } },
    select: { id: true, group: { select: { teamId: true } } },
  });
  const released = yield* db.slackImportChannel.updateMany({
    where: {
      importId,
      slackChannelId: channelId,
      decision: "fold",
      foldedPostId: null,
      foldSkipReason: null,
    },
    data: { decision: "keep" },
  });

  yield* Effect.logWarning("A Slack channel fold failed and stays ordinary content", {
    importId,
    slackChannelId: channelId,
  });
  yield* Effect.forEach(Option.toArray(Option.fromNullable(channel?.group?.teamId)), (teamId) =>
    scheduling.promote({ importId, teamId, restartKey: `fold-${channelId}` }),
  ).pipe(Effect.when(() => released.count > 0));
});
