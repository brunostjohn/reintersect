import type { ChatImportProvider } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import { openImportCircle } from "#chatImport/chat/circle";
import { isChatMode } from "#chatImport/chatMode";
import { startFileTrickle } from "#chatImport/fileTrickle";
import { queueChatImportMemory } from "#chatImport/memoryTrack";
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

interface ScheduleChatFollowUpsOptions {
  readonly importId: string;
  readonly teamIds: ReadonlyArray<string>;
}

const scheduleChatFollowUps = Effect.fn("chatImport.scheduleChatFollowUps")(function* ({
  importId,
  teamIds,
}: ScheduleChatFollowUpsOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const folds = yield* db.chatImportChannel.findMany({
    where: {
      importId,
      decision: "fold",
      foldedPostId: null,
      foldSkipReason: null,
      group: { confirmed: true, teamId: { in: [...teamIds] } },
    },
    select: { sourceChannelId: true, group: { select: { teamId: true } } },
  });
  const chatCircles = yield* Effect.filter(teamIds, (teamId) =>
    Effect.map(openImportCircle(teamId), Option.isSome),
  );
  const postsFolds = Array.filter(folds, ({ group }) =>
    Option.exists(
      Option.fromNullable(group?.teamId),
      (teamId) => !Array.contains(chatCircles, teamId),
    ),
  );

  yield* Effect.forEach(
    postsFolds,
    ({ sourceChannelId }) => scheduling.fold({ importId, channelId: sourceChannelId }),
    { discard: true },
  );
  yield* Effect.forEach(teamIds, (teamId) => scheduling.promote({ importId, teamId }), {
    discard: true,
  });
  yield* Effect.annotateCurrentSpan({
    "chat_import.follow_ups.chat_circles": chatCircles.length,
    "chat_import.follow_ups.folds": folds.length,
  });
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
  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.follow_ups.circles": teamIds.length,
  });
  yield* scheduling.materializeDms({ importId });
  yield* scheduling.scopeEmoji(importId);

  const chatImport = yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } });

  if (isChatMode(chatImport) && Array.isNonEmptyReadonlyArray(teamIds)) {
    yield* scheduleChatFollowUps({ importId, teamIds });
    yield* startFileTrickle(importId);
    yield* db.chatImport.updateMany({
      where: { id: importId },
      data: { followUpsScheduledAt: new Date(yield* Clock.currentTimeMillis) },
    });

    return { circles: teamIds.length };
  }

  yield* scheduling.indexArchive({ importId });
  yield* queueChatImportMemory(chatImport);
  yield* startFileTrickle(importId);

  const scheduledAt = yield* Clock.currentTimeMillis;

  yield* db.chatImportGroup.updateMany({
    where: { importId, confirmed: true, promotionCompletedAt: null },
    data: { promotionCompletedAt: new Date(scheduledAt) },
  });
  yield* scheduling
    .finalize({ importId, reason: "completed", restartKey: "archive-follow-ups" })
    .pipe(Effect.when(() => chatImport.messagesStatus === "completed"));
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

    const db = yield* PrismaService;

    const mode = yield* db.chatImport.findUnique({
      where: { id: importId },
      select: { historyMode: true },
    });
    const chat = mode?.historyMode === "chat";
    const classifyChains = provider === "discord" && !chat && (yield* hasOpenReplies(importId));

    yield* Effect.annotateCurrentSpan({ "chat_import.reply_chains.classify": classifyChains });

    if (!classifyChains) return yield* scheduleImportFollowUps({ importId });

    yield* scheduling.classifyReplyChains({ importId });

    return { circles: (yield* importTeamIds(importId)).length };
  },
);
