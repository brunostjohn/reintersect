import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect } from "effect";
import { startFileTrickle } from "#slackImport/fileTrickle";
import { SlackImportScheduling } from "#slackImport/scheduling";

interface ScheduleImportFollowUpsOptions {
  readonly importId: string;
}

export const scheduleImportFollowUps = Effect.fn("slackImport.scheduleImportFollowUps")(function* ({
  importId,
}: ScheduleImportFollowUpsOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const teams = yield* db.slackArchiveMessage.findMany({
    where: { importId },
    distinct: ["teamId"],
    select: { teamId: true },
  });
  const teamIds = Array.map(teams, ({ teamId }) => teamId);
  const folds = yield* db.slackImportChannel.findMany({
    where: {
      importId,
      decision: "fold",
      foldedPostId: null,
      foldSkipReason: null,
      group: { confirmed: true },
    },
    select: { slackChannelId: true },
    orderBy: { slackChannelId: "asc" },
  });
  const startedAt = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.follow_ups.circles": teamIds.length,
    "slack_import.follow_ups.folds": folds.length,
  });
  yield* db.slackImportGroup.updateMany({
    where: { importId, confirmed: true, teamId: { notIn: teamIds }, promotionCompletedAt: null },
    data: { promotionCompletedAt: new Date(startedAt) },
  });
  yield* Effect.forEach(
    folds,
    ({ slackChannelId }) => scheduling.fold({ importId, channelId: slackChannelId }),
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

  yield* db.slackImport.updateMany({
    where: { id: importId },
    data: { followUpsScheduledAt: new Date(scheduledAt) },
  });

  return { circles: teamIds.length };
});
