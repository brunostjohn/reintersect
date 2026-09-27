import { PrismaService } from "@reintersect/database";
import { Effect, Schema } from "effect";
import { BackfillScheduling } from "#backfills/central/scheduling";
import { createJob } from "#lib/jobs/index";

export const RecoverBackfills = createJob({
  id: "recover-backfills",
  payload: Schema.Struct({}),
  concurrency: 1,
  run: Effect.fn("jobs.recoverBackfills")(function* () {
    const db = yield* PrismaService;
    const scheduling = yield* BackfillScheduling;

    const runs = yield* db.backfillRun.findMany({
      where: { status: { in: ["queued", "running", "pausing", "cancelling"] } },
      select: { id: true },
      orderBy: { updatedAt: "asc" },
      take: 100,
    });
    yield* Effect.forEach(runs, ({ id }) => scheduling.schedule(id), {
      concurrency: 2,
      discard: true,
    });
  }),
});
