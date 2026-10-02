import type { RecordWarmupOutcomeOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Duration, Effect, Option } from "effect";
import { toAnalyticsOutcome } from "./classify";

const MILLIS_PER_SECOND = Duration.toMillis(Duration.seconds(1));

export const recordWarmupOutcome = Effect.fn("modelWarmup.recordOutcome")(function* ({
  account,
  dayLocal,
  plannedAt,
  outcome,
  at,
  resetsAt,
}: RecordWarmupOutcomeOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const { count } = yield* db.thirdPartyModelAuth.updateMany({
    where: {
      id: account.id,
      userId: account.userId,
      OR: [{ warmupDayLocal: null }, { warmupDayLocal: { lt: dayLocal } }],
    },
    data: {
      warmupDayLocal: dayLocal,
      warmupOutcome: outcome,
      warmupAt: new Date(outcome === "Missed" ? plannedAt : at),
      warmupResetsAt: Option.getOrNull(resetsAt),
    },
  });
  const recorded = count > 0;

  yield* Effect.annotateCurrentSpan({
    "model_warmup.provider": account.provider,
    "model_warmup.outcome": outcome,
    "model_warmup.recorded": recorded,
  });
  yield* analytics
    .forSubject({ userId: account.userId })
    .capture("model_window_warmup_finished", {
      model_provider: account.provider,
      outcome: toAnalyticsOutcome(outcome),
      send_delay_seconds: Math.max(0, Math.round((at - plannedAt) / MILLIS_PER_SECOND)),
      $insert_id: `model_window_warmup:${account.id}:${dayLocal}`,
    })
    .pipe(Effect.when(() => recorded));

  return recorded;
});
