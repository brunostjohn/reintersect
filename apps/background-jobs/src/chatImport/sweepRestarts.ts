import type { SweepTick } from "#chatImport/sweepTick";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { CHAT_IMPORT_FILES_STALL_GRACE } from "#chatImport/constants";
import { completeMessagesIfDone } from "#chatImport/messagesTrack";
import { transitionTrack } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { CIRCLES_BLOCKING_EXTRAS } from "#chatImport/slack/extras";
import {
  CHAT_IMPORT_TRACK_STALL_GRACE,
  SWEEP_BATCH_SIZE,
  staleBefore,
} from "#chatImport/sweepTick";

export const DM_PAIR_RESTART_BUDGET = 200;

const TRACK_UNSETTLED = ["queued", "running"] as const;

const StalledDmPairs = Schema.Array(
  Schema.Struct({
    importId: Schema.String,
    fromSourceUserId: Schema.String,
    toSourceUserId: Schema.String,
  }),
);

export const restartStalledFileChains = Effect.fn("chatImport.sweep.restartStalledFileChains")(
  function* (tick: SweepTick) {
    const db = yield* PrismaService;
    const scheduling = yield* ChatImportScheduling;

    const cutoff = staleBefore(tick, CHAT_IMPORT_FILES_STALL_GRACE);
    const stalled = yield* db.chatImport.findMany({
      where: {
        status: "active",
        filesStatus: "running",
        OR: [
          { filesNextRunAt: { lt: cutoff } },
          { filesNextRunAt: null, updatedAt: { lt: cutoff } },
        ],
      },
      orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
      select: { id: true, filesNextRunAt: true },
      take: SWEEP_BATCH_SIZE,
    });

    const restarted = yield* Effect.forEach(stalled, ({ id, filesNextRunAt }) =>
      Effect.gen(function* () {
        const claimed = yield* db.chatImport.updateMany({
          where: { id, status: "active", filesStatus: "running", filesNextRunAt },
          data: { filesNextRunAt: new Date(tick.nowMs) },
        });

        yield* scheduling
          .files({ importId: id, seq: tick.nowMs, delayMs: 0 })
          .pipe(Effect.when(() => claimed.count > 0));

        return claimed.count > 0;
      }),
    );

    return Array.filter(restarted, Boolean).length;
  },
);

export const restartStalledCircleCreation = Effect.fn(
  "chatImport.sweep.restartStalledCircleCreation",
)(function* (tick: SweepTick) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const stalled = yield* db.chatImport.findMany({
    where: {
      status: "active",
      circlesStatus: { in: [...TRACK_UNSETTLED] },
      updatedAt: { lt: staleBefore(tick, CHAT_IMPORT_TRACK_STALL_GRACE) },
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    select: { id: true },
    take: SWEEP_BATCH_SIZE,
  });

  yield* Effect.forEach(
    stalled,
    ({ id }) => scheduling.createCircles({ importId: id, restartKey: tick.restartKey }),
    { discard: true },
  );

  return stalled.length;
});

export const restartStalledExtras = Effect.fn("chatImport.sweep.restartStalledExtras")(function* (
  tick: SweepTick,
) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const stalled = yield* db.chatImport.findMany({
    where: {
      status: "active",
      extrasStatus: { in: [...TRACK_UNSETTLED] },
      updatedAt: { lt: staleBefore(tick, CHAT_IMPORT_TRACK_STALL_GRACE) },
      NOT: {
        circlesConfirmedAt: { not: null },
        circlesStatus: { in: [...CIRCLES_BLOCKING_EXTRAS] },
      },
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    select: { id: true },
    take: SWEEP_BATCH_SIZE,
  });

  yield* Effect.forEach(
    stalled,
    ({ id }) => scheduling.extras(id, { restartKey: tick.restartKey }),
    { discard: true },
  );

  return stalled.length;
});

export const restartStalledMessageParts = Effect.fn("chatImport.sweep.restartStalledMessageParts")(
  function* (tick: SweepTick) {
    const db = yield* PrismaService;
    const scheduling = yield* ChatImportScheduling;

    const stalled = yield* db.chatImportExportPart.findMany({
      where: {
        status: { in: ["inspected", "importing"] },
        updatedAt: { lt: staleBefore(tick, CHAT_IMPORT_TRACK_STALL_GRACE) },
        import: {
          status: "active",
          circlesConfirmedAt: { not: null },
          optionsConfirmedAt: { not: null },
          circlesStatus: { in: ["idle", "completed"] },
          extrasStatus: { notIn: [...TRACK_UNSETTLED] },
        },
      },
      orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
      select: { id: true },
      take: SWEEP_BATCH_SIZE,
    });

    yield* Effect.forEach(
      stalled,
      ({ id }) => scheduling.messages(id, { restartKey: tick.restartKey }),
      { discard: true },
    );

    return stalled.length;
  },
);

export const restartStalledProbes = Effect.fn("chatImport.sweep.restartStalledProbes")(function* (
  tick: SweepTick,
) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const stalled = yield* db.chatImport.findMany({
    where: {
      provider: "slack",
      status: "active",
      probeStatus: { in: [...TRACK_UNSETTLED] },
      updatedAt: { lt: staleBefore(tick, CHAT_IMPORT_TRACK_STALL_GRACE) },
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    select: { id: true, circlesConfirmedAt: true },
    take: SWEEP_BATCH_SIZE,
  });
  const [open, confirmed] = Array.partition(
    stalled,
    ({ circlesConfirmedAt }) => circlesConfirmedAt !== null,
  );

  yield* Effect.forEach(
    open,
    ({ id }) => scheduling.probe({ importId: id, continuation: tick.hourBucket }),
    { discard: true },
  );
  yield* Effect.forEach(
    confirmed,
    ({ id }) =>
      transitionTrack({ importId: id, track: "probe", from: TRACK_UNSETTLED, to: "completed" }),
    { discard: true },
  );

  return { restarted: open.length, closed: confirmed.length };
});

export const restartStalledDmPairs = Effect.fn("chatImport.sweep.restartStalledDmPairs")(function* (
  tick: SweepTick,
) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const cutoff = staleBefore(tick, CHAT_IMPORT_TRACK_STALL_GRACE).toISOString();
  const pairs = yield* db
    .$queryRaw(Prisma.sql`
        SELECT DISTINCT
          d."importId" AS "importId",
          LEAST(d."fromSourceUserId", d."toSourceUserId") AS "fromSourceUserId",
          GREATEST(d."fromSourceUserId", d."toSourceUserId") AS "toSourceUserId"
        FROM "ChatImportDirectMessage" AS d
        JOIN "ChatImport" AS i ON i."id" = d."importId"
        JOIN "ChatImportPerson" AS fp ON fp."importId" = d."importId"
          AND fp."sourceUserId" = LEAST(d."fromSourceUserId", d."toSourceUserId")
        JOIN "ChatImportPerson" AS tp ON tp."importId" = d."importId"
          AND tp."sourceUserId" = GREATEST(d."fromSourceUserId", d."toSourceUserId")
        JOIN "member" AS fm ON fm."id" = fp."matchedMemberId"
          AND fm."organizationId" = i."organizationId" AND NOT fm."deactivated"
        JOIN "member" AS tm ON tm."id" = tp."matchedMemberId"
          AND tm."organizationId" = i."organizationId" AND NOT tm."deactivated"
        WHERE i."status" = 'active'
          AND i."followUpsScheduledAt" < ${cutoff}::timestamp(3)
          AND d."materializedAt" IS NULL
          AND d."importedAt" < ${cutoff}::timestamp(3)
          AND fm."id" <> tm."id"
          AND NOT EXISTS (
            SELECT 1 FROM "ChatImportDirectMessage" AS recent
            WHERE recent."importId" = d."importId"
              AND recent."materializedAt" >= ${cutoff}::timestamp(3)
          )
        ORDER BY 1, 2, 3
        LIMIT ${DM_PAIR_RESTART_BUDGET}
      `)
    .pipe(Effect.flatMap((rows) => Schema.decodeUnknown(StalledDmPairs)(rows).pipe(Effect.orDie)));

  yield* Effect.forEach(
    pairs,
    (pair) => scheduling.materializeDmPair({ ...pair, restartKey: tick.restartKey }),
    { discard: true },
  );

  return pairs.length;
});

export const retryOwedFollowUps = Effect.fn("chatImport.sweep.retryOwedFollowUps")(function* (
  tick: SweepTick,
) {
  const db = yield* PrismaService;

  const owed = yield* db.chatImport.findMany({
    where: {
      status: "active",
      updatedAt: { lt: staleBefore(tick, CHAT_IMPORT_TRACK_STALL_GRACE) },
      exportParts: { some: { status: "imported" } },
      OR: [
        { messagesStatus: { in: [...TRACK_UNSETTLED] } },
        { messagesStatus: "completed", followUpsScheduledAt: null },
      ],
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    select: { id: true },
    take: SWEEP_BATCH_SIZE,
  });

  yield* Effect.forEach(owed, ({ id }) => completeMessagesIfDone(id), { discard: true });

  return owed.length;
});
