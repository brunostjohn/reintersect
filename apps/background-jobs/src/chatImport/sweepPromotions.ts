import type { SweepTick } from "#chatImport/sweepTick";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { CHAT_IMPORT_PROMOTION_STALL_GRACE } from "#chatImport/constants";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { SWEEP_BATCH_SIZE, staleBefore } from "#chatImport/sweepTick";

export const PROMOTION_RESTART_BUDGET = 100;

const UNPROMOTED_CIRCLE = {
  confirmed: true,
  teamId: { not: null },
  promotionCompletedAt: null,
} as const;

const stalledPromotionImports = Effect.fn("chatImport.sweep.stalledPromotionImports")(function* (
  cutoff: Date,
) {
  const db = yield* PrismaService;

  const candidates = yield* db.chatImport.findMany({
    where: {
      status: "active",
      messagesStatus: "completed",
      followUpsScheduledAt: { lt: cutoff },
      groups: { some: UNPROMOTED_CIRCLE },
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    select: { id: true },
    take: SWEEP_BATCH_SIZE,
  });
  const stalled = yield* Effect.filter(candidates, ({ id }) =>
    db.chatArchiveMessage
      .findFirst({ where: { importId: id, promotedAt: { gte: cutoff } }, select: { id: true } })
      .pipe(Effect.map((recent) => recent === null)),
  );

  return Array.map(stalled, ({ id }) => id);
});

export const restartStalledPromotions = Effect.fn("chatImport.sweep.restartStalledPromotions")(
  function* (tick: SweepTick) {
    const db = yield* PrismaService;
    const scheduling = yield* ChatImportScheduling;

    const stalledImports = yield* stalledPromotionImports(
      staleBefore(tick, CHAT_IMPORT_PROMOTION_STALL_GRACE),
    );

    if (Array.isEmptyArray(stalledImports)) return 0;

    const groups = yield* db.chatImportGroup.findMany({
      where: { ...UNPROMOTED_CIRCLE, importId: { in: stalledImports } },
      orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
      select: { id: true, importId: true, teamId: true },
      take: PROMOTION_RESTART_BUDGET,
    });
    const circles = pipe(
      groups,
      Array.filterMap(({ importId, teamId }) =>
        Option.map(Option.fromNullable(teamId), (id) => ({ importId, teamId: id })),
      ),
      Array.dedupeWith(
        (left, right) => left.importId === right.importId && left.teamId === right.teamId,
      ),
    );

    yield* Effect.forEach(
      circles,
      ({ importId, teamId }) =>
        scheduling.promote({ importId, teamId, restartKey: tick.restartKey }),
      { discard: true },
    );
    yield* db.chatImportGroup.updateMany({
      where: { id: { in: Array.map(groups, ({ id }) => id) } },
      data: { updatedAt: new Date(tick.nowMs) },
    });

    return circles.length;
  },
);
