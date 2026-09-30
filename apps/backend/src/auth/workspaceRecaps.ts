import { CALL_WITH_PUBLIC_PAGE, invalidatePublicRecaps } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { runAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Duration, Effect } from "effect";
import { ReintersectRuntime } from "#effects";

const WORKSPACE_DELETE_REVALIDATION_DELAY = Duration.seconds(30);

export const invalidateWorkspacePublicRecaps = (organizationId: string) =>
  runAndIgnoreFailure(
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const calls = yield* db.call.findMany({
        where: { organizationId, ...CALL_WITH_PUBLIC_PAGE },
        select: { id: true },
      });

      yield* invalidatePublicRecaps({
        callIds: Array.map(calls, ({ id }) => id),
        delayMs: Duration.toMillis(WORKSPACE_DELETE_REVALIDATION_DELAY),
      });
    }),
    {
      label: "Invalidating a deleted workspace's public recaps failed",
      context: { organizationId },
    },
    ReintersectRuntime.runPromise,
  );
