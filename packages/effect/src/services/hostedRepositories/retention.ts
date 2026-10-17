import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect } from "effect";
import { HOSTED_REPOSITORY_RETENTION, HOSTED_REPOSITORY_SWEEP_BATCH } from "./constants";
import { HOSTED_REPOSITORY_SELECT, toHostedRepositoryRecord } from "./records";

export const hostedRepositoriesDueForRetirement = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const cutoff = new Date(now - Duration.toMillis(HOSTED_REPOSITORY_RETENTION));
  const rows = yield* db.hostedRepository.findMany({
    where: { provider: "CodeStorage", status: "Moved", movedAt: { lt: cutoff } },
    select: HOSTED_REPOSITORY_SELECT,
    orderBy: { movedAt: "asc" },
    take: HOSTED_REPOSITORY_SWEEP_BATCH,
  });

  return yield* Effect.forEach(rows, toHostedRepositoryRecord);
}).pipe(Effect.withSpan("hostedRepositories.dueForRetirement"));
