import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Option, pipe } from "effect";
import { MemoryScheduling } from "#memory/scheduling";
import {
  SLACK_FAILED_IMPORT_TTL,
  SLACK_FILES_STALL_GRACE,
  SLACK_IMPORT_MEMORY_GIVE_UP_AFTER,
  SLACK_IMPORT_MEMORY_STALL_GRACE,
  SLACK_PROMOTION_STALL_GRACE,
} from "#slackImport/constants";
import { deleteExportObject } from "#slackImport/exportArchive";
import { finalizeSlackImport, isReadyToFinalize } from "#slackImport/finalize";
import { moveMemoryTrack } from "#slackImport/memoryTrack";
import { completeMessagesIfDone } from "#slackImport/messages";
import { SlackImportScheduling } from "#slackImport/scheduling";

const DOWNLOAD_RECLAIM_AFTER = Duration.minutes(15);

const RESERVED_PART_TTL = Duration.hours(24);

const IDLE_IMPORT_TTL = Duration.days(30);

const SWEEP_BATCH_SIZE = 100;

const restartStalledFileChains = Effect.fn("slackImport.sweep.restartStalledFileChains")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const cutoff = new Date(nowMs - Duration.toMillis(SLACK_FILES_STALL_GRACE));
  const stalled = yield* db.slackImport.findMany({
    where: {
      status: "active",
      filesStatus: "running",
      files: { some: { status: "pending" } },
      OR: [{ filesNextRunAt: { lt: cutoff } }, { filesNextRunAt: null, updatedAt: { lt: cutoff } }],
    },
    select: { id: true, filesNextRunAt: true },
    take: SWEEP_BATCH_SIZE,
  });

  yield* Effect.forEach(
    stalled,
    ({ id, filesNextRunAt }) =>
      Effect.gen(function* () {
        const claimed = yield* db.slackImport.updateMany({
          where: { id, filesNextRunAt },
          data: { filesNextRunAt: new Date(nowMs) },
        });

        yield* scheduling
          .files({ importId: id, seq: nowMs, delayMs: 0 })
          .pipe(Effect.when(() => claimed.count > 0));
      }),
    { discard: true },
  );

  return stalled.length;
});

const reclaimStaleDownloads = Effect.fn("slackImport.sweep.reclaimStaleDownloads")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  const reclaimed = yield* db.slackImportFile.updateMany({
    where: {
      status: "downloading",
      updatedAt: { lt: new Date(nowMs - Duration.toMillis(DOWNLOAD_RECLAIM_AFTER)) },
    },
    data: { status: "pending" },
  });

  return reclaimed.count;
});

const deleteAbandonedParts = Effect.fn("slackImport.sweep.deleteAbandonedParts")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  const abandoned = yield* db.slackImportExportPart.findMany({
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
        Effect.zipRight(db.slackImportExportPart.deleteMany({ where: { id, status: "reserved" } })),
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

  const unmatched = yield* db.slackImportPerson.findMany({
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
          db.slackImportPerson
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
}).pipe(Effect.withSpan("slackImport.sweep.rematchPeople"));

const finalizeSettledImports = Effect.fn("slackImport.sweep.finalizeSettledImports")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;

  const idleCutoff = new Date(nowMs - Duration.toMillis(IDLE_IMPORT_TTL));
  const candidates = yield* db.slackImport.findMany({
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

      return yield* finalizeSlackImport({ importId: row.id, reason });
    }),
  );

  return pipe(finalized, Array.filter(Boolean)).length;
});

const restartStalledPromotions = Effect.fn("slackImport.sweep.restartStalledPromotions")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const cutoffMs = nowMs - Duration.toMillis(SLACK_PROMOTION_STALL_GRACE);
  const groups = yield* db.slackImportGroup.findMany({
    where: {
      confirmed: true,
      teamId: { not: null },
      promotionCompletedAt: null,
      import: { status: "active", messagesStatus: "completed" },
    },
    distinct: ["importId", "teamId"],
    select: { importId: true, teamId: true },
    take: SWEEP_BATCH_SIZE,
  });
  const circles = Array.filterMap(groups, ({ importId, teamId }) =>
    Option.map(Option.fromNullable(teamId), (id) => ({ importId, teamId: id })),
  );
  const stalled = yield* Effect.filter(circles, ({ importId, teamId }) =>
    db.slackArchiveMessage
      .aggregate({
        where: { importId, teamId },
        _max: { importedAt: true, promotedAt: true },
      })
      .pipe(
        Effect.map(({ _max }) =>
          Option.exists(
            Option.fromNullable(_max.importedAt),
            (importedAt) =>
              Math.max(importedAt.getTime(), _max.promotedAt?.getTime() ?? 0) < cutoffMs,
          ),
        ),
      ),
  );

  yield* Effect.forEach(
    stalled,
    ({ importId, teamId }) =>
      scheduling.promote({ importId, teamId, restartKey: `sweep-${nowMs}` }),
    { discard: true },
  );

  return stalled.length;
});

const restartStalledMemory = Effect.fn("slackImport.sweep.restartStalledMemory")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;
  const memoryScheduling = yield* MemoryScheduling;
  const scheduling = yield* SlackImportScheduling;

  const giveUpBefore = nowMs - Duration.toMillis(SLACK_IMPORT_MEMORY_GIVE_UP_AFTER);
  const stalled = yield* db.slackImport.findMany({
    where: {
      status: { in: ["active", "completed"] },
      memoryStatus: { in: ["queued", "running"] },
      updatedAt: { lt: new Date(nowMs - Duration.toMillis(SLACK_IMPORT_MEMORY_STALL_GRACE)) },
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
        : memoryScheduling.scheduleSlackImportMemory({
            importId: id,
            restartKey: `sweep-${nowMs}`,
            unitsDone: memoryUnitsDone,
          }),
    { discard: true },
  );

  return stalled.length;
});

const finalizeIdleFailedImports = Effect.fn("slackImport.sweep.finalizeIdleFailedImports")(
  function* (nowMs: number) {
    const db = yield* PrismaService;

    const failed = yield* db.slackImport.findMany({
      where: {
        status: "failed",
        updatedAt: { lt: new Date(nowMs - Duration.toMillis(SLACK_FAILED_IMPORT_TTL)) },
        OR: [
          { activeOrganizationId: { not: null } },
          { private: { is: { tokenEnvelope: { not: null } } } },
        ],
      },
      select: { id: true },
      take: SWEEP_BATCH_SIZE,
    });
    const finalized = yield* Effect.forEach(failed, ({ id }) =>
      finalizeSlackImport({ importId: id, reason: "idle" }),
    );

    return Array.filter(finalized, Boolean).length;
  },
);

export const runSlackImportSweep = Effect.gen(function* () {
  const now = yield* Clock.currentTimeMillis;

  const reclaimed = yield* reclaimStaleDownloads(now);
  const restarted = yield* restartStalledFileChains(now);
  const abandoned = yield* deleteAbandonedParts(now);
  const rematched = yield* rematchPeople;
  const promotionsRestarted = yield* restartStalledPromotions(now);
  const memoryRestarted = yield* restartStalledMemory(now);
  const finalized = yield* finalizeSettledImports(now);
  const failedFinalized = yield* finalizeIdleFailedImports(now);

  yield* Effect.annotateCurrentSpan({
    "slack_import.sweep.restarted": restarted,
    "slack_import.sweep.reclaimed": reclaimed,
    "slack_import.sweep.abandoned_parts": abandoned,
    "slack_import.sweep.rematched": rematched,
    "slack_import.sweep.promotions_restarted": promotionsRestarted,
    "slack_import.sweep.memory_restarted": memoryRestarted,
    "slack_import.sweep.finalized": finalized,
    "slack_import.sweep.failed_finalized": failedFinalized,
  });
}).pipe(Effect.withSpan("slackImport.sweep"));
