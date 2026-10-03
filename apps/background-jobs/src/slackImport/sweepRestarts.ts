import type { SweepTick } from "#slackImport/sweepTick";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { SLACK_FILES_STALL_GRACE } from "#slackImport/constants";
import { CIRCLES_BLOCKING_EXTRAS } from "#slackImport/extras";
import { completeMessagesIfDone } from "#slackImport/messages";
import { transitionTrack } from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";
import { SLACK_TRACK_STALL_GRACE, SWEEP_BATCH_SIZE, staleBefore } from "#slackImport/sweepTick";

export const DM_PAIR_RESTART_BUDGET = 200;

const TRACK_UNSETTLED = ["queued", "running"] as const;

const StalledDmPairs = Schema.Array(
  Schema.Struct({
    importId: Schema.String,
    fromSlackUserId: Schema.String,
    toSlackUserId: Schema.String,
  }),
);

export const restartStalledFileChains = Effect.fn("slackImport.sweep.restartStalledFileChains")(
  function* (tick: SweepTick) {
    const db = yield* PrismaService;
    const scheduling = yield* SlackImportScheduling;

    const cutoff = staleBefore(tick, SLACK_FILES_STALL_GRACE);
    const stalled = yield* db.slackImport.findMany({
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
        const claimed = yield* db.slackImport.updateMany({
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
  "slackImport.sweep.restartStalledCircleCreation",
)(function* (tick: SweepTick) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const stalled = yield* db.slackImport.findMany({
    where: {
      status: "active",
      circlesStatus: { in: [...TRACK_UNSETTLED] },
      updatedAt: { lt: staleBefore(tick, SLACK_TRACK_STALL_GRACE) },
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

export const restartStalledExtras = Effect.fn("slackImport.sweep.restartStalledExtras")(function* (
  tick: SweepTick,
) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const stalled = yield* db.slackImport.findMany({
    where: {
      status: "active",
      extrasStatus: { in: [...TRACK_UNSETTLED] },
      updatedAt: { lt: staleBefore(tick, SLACK_TRACK_STALL_GRACE) },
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

export const restartStalledMessageParts = Effect.fn("slackImport.sweep.restartStalledMessageParts")(
  function* (tick: SweepTick) {
    const db = yield* PrismaService;
    const scheduling = yield* SlackImportScheduling;

    const stalled = yield* db.slackImportExportPart.findMany({
      where: {
        status: { in: ["inspected", "importing"] },
        updatedAt: { lt: staleBefore(tick, SLACK_TRACK_STALL_GRACE) },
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

export const restartStalledProbes = Effect.fn("slackImport.sweep.restartStalledProbes")(function* (
  tick: SweepTick,
) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const stalled = yield* db.slackImport.findMany({
    where: {
      status: "active",
      probeStatus: { in: [...TRACK_UNSETTLED] },
      updatedAt: { lt: staleBefore(tick, SLACK_TRACK_STALL_GRACE) },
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

export const restartStalledDmPairs = Effect.fn("slackImport.sweep.restartStalledDmPairs")(
  function* (tick: SweepTick) {
    const db = yield* PrismaService;
    const scheduling = yield* SlackImportScheduling;

    const cutoff = staleBefore(tick, SLACK_TRACK_STALL_GRACE).toISOString();
    const pairs = yield* db
      .$queryRaw(Prisma.sql`
        SELECT DISTINCT
          d."importId" AS "importId",
          LEAST(d."fromSlackUserId", d."toSlackUserId") AS "fromSlackUserId",
          GREATEST(d."fromSlackUserId", d."toSlackUserId") AS "toSlackUserId"
        FROM "SlackImportDirectMessage" AS d
        JOIN "SlackImport" AS i ON i."id" = d."importId"
        JOIN "SlackImportPerson" AS fp ON fp."importId" = d."importId"
          AND fp."slackUserId" = LEAST(d."fromSlackUserId", d."toSlackUserId")
        JOIN "SlackImportPerson" AS tp ON tp."importId" = d."importId"
          AND tp."slackUserId" = GREATEST(d."fromSlackUserId", d."toSlackUserId")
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
            SELECT 1 FROM "SlackImportDirectMessage" AS recent
            WHERE recent."importId" = d."importId"
              AND recent."materializedAt" >= ${cutoff}::timestamp(3)
          )
        ORDER BY 1, 2, 3
        LIMIT ${DM_PAIR_RESTART_BUDGET}
      `)
      .pipe(
        Effect.flatMap((rows) => Schema.decodeUnknown(StalledDmPairs)(rows).pipe(Effect.orDie)),
      );

    yield* Effect.forEach(
      pairs,
      (pair) => scheduling.materializeDmPair({ ...pair, restartKey: tick.restartKey }),
      { discard: true },
    );

    return pairs.length;
  },
);

export const retryOwedFollowUps = Effect.fn("slackImport.sweep.retryOwedFollowUps")(function* (
  tick: SweepTick,
) {
  const db = yield* PrismaService;

  const owed = yield* db.slackImport.findMany({
    where: {
      status: "active",
      updatedAt: { lt: staleBefore(tick, SLACK_TRACK_STALL_GRACE) },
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
