import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { BackfillScheduling } from "#backfills/central/scheduling";
import { RecoverBackfillsDefinition } from "#jobDefinitions/recoverBackfills";
import { implementJob } from "#lib/jobs/index";

export const RecoverBackfills = implementJob(RecoverBackfillsDefinition, {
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
