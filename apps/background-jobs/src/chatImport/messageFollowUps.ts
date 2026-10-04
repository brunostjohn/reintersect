import type { ChatImportProvider } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect } from "effect";
import { startFileTrickle } from "#chatImport/fileTrickle";
import { hasOpenReplies } from "#chatImport/replyChains/load";
import { ChatImportScheduling } from "#chatImport/scheduling";

const importTeamIds = Effect.fn("chatImport.importTeamIds")(function* (importId: string) {
  const db = yield* PrismaService;

  const teams = yield* db.chatArchiveMessage.findMany({
    where: { importId },
    distinct: ["teamId"],
    select: { teamId: true },
  });

  return Array.map(teams, ({ teamId }) => teamId);
});

interface ScheduleImportFollowUpsOptions {
  readonly importId: string;
}

export const scheduleImportFollowUps = Effect.fn("chatImport.scheduleImportFollowUps")(function* ({
  importId,
}: ScheduleImportFollowUpsOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const teamIds = yield* importTeamIds(importId);
  const folds = yield* db.chatImportChannel.findMany({
    where: {
      importId,
      decision: "fold",
      foldedPostId: null,
      foldSkipReason: null,
      group: { confirmed: true },
    },
    select: { sourceChannelId: true },
    orderBy: { sourceChannelId: "asc" },
  });
  const startedAt = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.follow_ups.circles": teamIds.length,
    "slack_import.follow_ups.folds": folds.length,
  });
  yield* db.chatImportGroup.updateMany({
    where: { importId, confirmed: true, teamId: { notIn: teamIds }, promotionCompletedAt: null },
    data: { promotionCompletedAt: new Date(startedAt) },
  });
  yield* Effect.forEach(
    folds,
    ({ sourceChannelId }) => scheduling.fold({ importId, channelId: sourceChannelId }),
    { discard: true },
  );
  yield* Effect.forEach(teamIds, (teamId) => scheduling.promote({ importId, teamId }), {
    discard: true,
  });
  yield* scheduling.materializeDms({ importId });
  yield* scheduling.scopeEmoji(importId);
  yield* scheduling.indexArchive({ importId });
  yield* startFileTrickle(importId);

  const scheduledAt = yield* Clock.currentTimeMillis;

  yield* db.chatImport.updateMany({
    where: { id: importId },
    data: { followUpsScheduledAt: new Date(scheduledAt) },
  });

  return { circles: teamIds.length };
});

interface ScheduleMessagesFollowUpsOptions {
  readonly importId: string;
  readonly provider: ChatImportProvider;
}

export const scheduleMessagesFollowUps = Effect.fn("chatImport.scheduleMessagesFollowUps")(
  function* ({ importId, provider }: ScheduleMessagesFollowUpsOptions) {
    const scheduling = yield* ChatImportScheduling;

    const classifyChains = provider === "discord" && (yield* hasOpenReplies(importId));

    yield* Effect.annotateCurrentSpan({ "chat_import.reply_chains.classify": classifyChains });

    if (!classifyChains) return yield* scheduleImportFollowUps({ importId });

    yield* scheduling.classifyReplyChains({ importId });

    return { circles: (yield* importTeamIds(importId)).length };
  },
);
