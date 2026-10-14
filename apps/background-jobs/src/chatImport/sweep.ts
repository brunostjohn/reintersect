import type { SweepTick } from "#chatImport/sweepTick";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Option, pipe } from "effect";
import {
  CHAT_IMPORT_FAILED_TTL,
  CHAT_IMPORT_MEMORY_GIVE_UP_AFTER,
  CHAT_IMPORT_MEMORY_STALL_GRACE,
} from "#chatImport/constants";
import { restartStalledDiscordHistory } from "#chatImport/discord/crawl/sweep";
import { scheduleOwedDiscordLeaves } from "#chatImport/discord/lifecycle/sweep";
import { deleteExportObject } from "#chatImport/exportArchive";
import { finalizeChatImport, isReadyToFinalize } from "#chatImport/finalize";
import { moveMemoryTrack } from "#chatImport/memoryTrack";
import { completeMessagesIfDone } from "#chatImport/messagesTrack";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { restartStalledStructure } from "#chatImport/structure/sweep";
import { restartStalledArchiveIndexes } from "#chatImport/sweepArchiveIndex";
import { restartStalledPromotions } from "#chatImport/sweepPromotions";
import {
  restartStalledCircleCreation,
  restartStalledDmPairs,
  restartStalledExtras,
  restartStalledFileChains,
  restartStalledMessageParts,
  restartStalledProbes,
  retryOwedFollowUps,
} from "#chatImport/sweepRestarts";
import { restartTokenRevocations } from "#chatImport/sweepTerminal";
import { SWEEP_BATCH_SIZE, sweepTick } from "#chatImport/sweepTick";
import { MemoryScheduling } from "#memory/scheduling";

const DOWNLOAD_RECLAIM_AFTER = Duration.minutes(15);

const RESERVED_PART_TTL = Duration.hours(24);

const IDLE_IMPORT_TTL = Duration.days(30);

const reclaimStaleDownloads = Effect.fn("chatImport.sweep.reclaimStaleDownloads")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  const reclaimed = yield* db.chatImportFile.updateMany({
    where: {
      status: "downloading",
      updatedAt: { lt: new Date(nowMs - Duration.toMillis(DOWNLOAD_RECLAIM_AFTER)) },
    },
    data: { status: "pending" },
  });

  return reclaimed.count;
});

const deleteAbandonedParts = Effect.fn("chatImport.sweep.deleteAbandonedParts")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  const abandoned = yield* db.chatImportExportPart.findMany({
    where: {
      status: "reserved",
      createdAt: { lt: new Date(nowMs - Duration.toMillis(RESERVED_PART_TTL)) },
    },
    select: { id: true, importId: true, objectKey: true },
    take: SWEEP_BATCH_SIZE,
  });

  yield* Effect.forEach(
    abandoned,
    ({ id, objectKey }) =>
      deleteExportObject(objectKey).pipe(
        Effect.zipRight(db.chatImportExportPart.deleteMany({ where: { id, status: "reserved" } })),
      ),
    { discard: true },
  );
  yield* Effect.forEach(
    Array.dedupe(Array.map(abandoned, ({ importId }) => importId)),
    completeMessagesIfDone,
    { discard: true },
  );

  return abandoned.length;
});

const rematchPeople = Effect.gen(function* () {
  const db = yield* PrismaService;

  const unmatched = yield* db.chatImportPerson.findMany({
    where: {
      matchedMemberId: null,
      isBot: false,
      isDeleted: false,
      import: { status: "active" },
      contact: { email: { not: null } },
    },
    select: {
      id: true,
      contact: { select: { email: true } },
      import: { select: { organizationId: true } },
    },
    take: SWEEP_BATCH_SIZE * 5,
  });

  const matched = yield* Effect.forEach(unmatched, (person) =>
    Effect.gen(function* () {
      const email = person.contact?.email ?? "";
      const member = yield* db.member.findFirst({
        where: {
          organizationId: person.import.organizationId,
          deactivated: false,
          user: { email: { equals: email, mode: "insensitive" } },
        },
        select: { id: true, userId: true },
      });

      return yield* Option.match(Option.fromNullable(member), {
        onNone: () => Effect.succeed(0),
        onSome: ({ id, userId }) =>
          db.chatImportPerson
            .updateMany({
              where: { id: person.id, matchedMemberId: null },
              data: {
                matchedMemberId: id,
                matchedUserId: userId,
                inviteDecision: "existing",
                inviteStatus: "alreadyMember",
              },
            })
            .pipe(Effect.map(({ count }) => count)),
      });
    }),
  );

  return Array.reduce(matched, 0, (total, count) => total + count);
}).pipe(Effect.withSpan("chatImport.sweep.rematchPeople"));

const finalizeSettledImports = Effect.fn("chatImport.sweep.finalizeSettledImports")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  const idleCutoff = new Date(nowMs - Duration.toMillis(IDLE_IMPORT_TTL));
  const candidates = yield* db.chatImport.findMany({
    where: {
      status: "active",
      OR: [
        {
          messagesStatus: { in: ["completed", "skipped", "failed"] },
          filesStatus: { in: ["completed", "skipped", "failed"] },
        },
        { updatedAt: { lt: idleCutoff } },
      ],
    },
    take: SWEEP_BATCH_SIZE,
  });

  const finalized = yield* Effect.forEach(candidates, (row) =>
    Effect.gen(function* () {
      const ready = yield* isReadyToFinalize(row);
      const reason = ready ? ("completed" as const) : ("idle" as const);

      if (!ready && row.updatedAt >= idleCutoff) return false;

      return yield* finalizeChatImport({ importId: row.id, reason });
    }),
  );

  return pipe(finalized, Array.filter(Boolean)).length;
});

const restartStalledMemory = Effect.fn("chatImport.sweep.restartStalledMemory")(function* ({
  nowMs,
  restartKey,
}: SweepTick) {
  const db = yield* PrismaService;
  const memoryScheduling = yield* MemoryScheduling;
  const scheduling = yield* ChatImportScheduling;

  const giveUpBefore = nowMs - Duration.toMillis(CHAT_IMPORT_MEMORY_GIVE_UP_AFTER);
  const stalled = yield* db.chatImport.findMany({
    where: {
      status: { in: ["active", "completed"] },
      memoryStatus: { in: ["queued", "running"] },
      updatedAt: { lt: new Date(nowMs - Duration.toMillis(CHAT_IMPORT_MEMORY_STALL_GRACE)) },
    },
    select: { id: true, memoryUnitsDone: true, updatedAt: true },
    take: SWEEP_BATCH_SIZE,
  });

  yield* Effect.forEach(
    stalled,
    ({ id, memoryUnitsDone, updatedAt }) =>
      updatedAt.getTime() < giveUpBefore
        ? moveMemoryTrack({ importId: id, from: ["queued", "running"], to: "failed" }).pipe(
            Effect.zipRight(
              scheduling.finalize({ importId: id, reason: "completed", restartKey: "memory" }),
            ),
          )
        : memoryScheduling.scheduleChatImportMemory({
            importId: id,
            restartKey,
            unitsDone: memoryUnitsDone,
          }),
    { discard: true },
  );

  return stalled.length;
});

const finalizeIdleFailedImports = Effect.fn("chatImport.sweep.finalizeIdleFailedImports")(
  function* (nowMs: number) {
    const db = yield* PrismaService;

    const failed = yield* db.chatImport.findMany({
      where: {
        status: "failed",
        updatedAt: { lt: new Date(nowMs - Duration.toMillis(CHAT_IMPORT_FAILED_TTL)) },
        OR: [
          { activeOrganizationId: { not: null } },
          { private: { is: { tokenEnvelope: { not: null } } } },
        ],
      },
      select: { id: true },
      take: SWEEP_BATCH_SIZE,
    });
    const finalized = yield* Effect.forEach(failed, ({ id }) =>
      finalizeChatImport({ importId: id, reason: "idle" }),
    );

    return Array.filter(finalized, Boolean).length;
  },
);

export const runChatImportSweep = Effect.gen(function* () {
  const now = yield* Clock.currentTimeMillis;

  const tick = sweepTick(now);
  const reclaimed = yield* reclaimStaleDownloads(now);
  const filesRestarted = yield* restartStalledFileChains(tick);
  const abandoned = yield* deleteAbandonedParts(now);
  const rematched = yield* rematchPeople;
  const circlesRestarted = yield* restartStalledCircleCreation(tick);
  const extrasRestarted = yield* restartStalledExtras(tick);
  const messagePartsRestarted = yield* restartStalledMessageParts(tick);
  const probes = yield* restartStalledProbes(tick);
  const followUpsRetried = yield* retryOwedFollowUps(tick);
  const promotionsRestarted = yield* restartStalledPromotions(tick);
  const archiveIndexesRestarted = yield* restartStalledArchiveIndexes(tick);
  const dmPairsRestarted = yield* restartStalledDmPairs(tick);
  const memoryRestarted = yield* restartStalledMemory(tick);
  const finalized = yield* finalizeSettledImports(now);
  const failedFinalized = yield* finalizeIdleFailedImports(now);
  const tokenRevocationsRestarted = yield* restartTokenRevocations(tick);
  const discordHistoryRestarted = yield* restartStalledDiscordHistory(tick);
  const discordLeavesScheduled = yield* scheduleOwedDiscordLeaves(tick);
  const structureRestarted = yield* restartStalledStructure(tick);

  yield* Effect.annotateCurrentSpan({
    "slack_import.sweep.files_restarted": filesRestarted,
    "slack_import.sweep.reclaimed": reclaimed,
    "slack_import.sweep.abandoned_parts": abandoned,
    "slack_import.sweep.rematched": rematched,
    "slack_import.sweep.circles_restarted": circlesRestarted,
    "slack_import.sweep.extras_restarted": extrasRestarted,
    "slack_import.sweep.message_parts_restarted": messagePartsRestarted,
    "slack_import.sweep.probes_restarted": probes.restarted,
    "slack_import.sweep.probes_closed": probes.closed,
    "slack_import.sweep.follow_ups_retried": followUpsRetried,
    "slack_import.sweep.promotions_restarted": promotionsRestarted,
    "slack_import.sweep.archive_indexes_restarted": archiveIndexesRestarted,
    "slack_import.sweep.dm_pairs_restarted": dmPairsRestarted,
    "slack_import.sweep.memory_restarted": memoryRestarted,
    "slack_import.sweep.finalized": finalized,
    "slack_import.sweep.failed_finalized": failedFinalized,
    "slack_import.sweep.token_revocations_restarted": tokenRevocationsRestarted,
    "chat_import.sweep.discord_history_restarted": discordHistoryRestarted,
    "chat_import.sweep.discord_leaves_scheduled": discordLeavesScheduled,
    "chat_import.sweep.structure_restarted": structureRestarted,
  });
}).pipe(Effect.withSpan("chatImport.sweep"));
