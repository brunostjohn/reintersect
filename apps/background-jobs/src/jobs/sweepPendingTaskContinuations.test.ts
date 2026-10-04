import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Duration, Effect, Layer, Option } from "effect";
import { STALE_CONTINUATION_CLAIM_TIMEOUT } from "#services/codingRuntimeContinuations";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { SweepPendingTaskContinuations } from "./sweepPendingTaskContinuations";

const sweepFixture = (conversationIds: ReadonlyArray<string>) => {
  const queries: Array<Record<string, unknown>> = [];
  const scheduled: Array<string> = [];
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationTask: {
        findMany: (request: Record<string, unknown>) =>
          Effect.sync(() => {
            queries.push(request);

            return conversationIds.map((conversationId) => ({ conversationId }));
          }),
      },
    } as unknown as PrismaService),
    Layer.succeed(CodingRuntimeScheduling, {
      deferSandboxStop: () => Effect.void,
      scheduleCommandWatch: () => Effect.void,
      scheduleSandboxStop: () => Effect.void,
      scheduleCacheSave: () => Effect.void,
      scheduleReviewSnapshot: () => Effect.void,
      resumeCommandWatches: () => Effect.void,
      scheduleContinuations: (conversationId: string) =>
        Effect.sync(() => {
          scheduled.push(conversationId);
        }),
      scheduleRepositorySetup: () => Effect.void,
    }),
  );

  return { layer, queries, scheduled };
};

describe("SweepPendingTaskContinuations", () => {
  it.effect("re-drives one continuation per conversation past the cutoffs", () => {
    const fixture = sweepFixture(["conversation-1", "conversation-2"]);

    return Effect.gen(function* () {
      yield* SweepPendingTaskContinuations.run({}, Option.none());

      expect(fixture.queries[0]).toMatchObject({
        where: {
          OR: [
            {
              continuationState: "Pending",
              finishedAt: { lt: new Date(-Duration.toMillis(Duration.seconds(30))) },
            },
            {
              continuationState: "Claimed",
              continuationClaimedAt: {
                lt: new Date(-Duration.toMillis(STALE_CONTINUATION_CLAIM_TIMEOUT)),
              },
            },
          ],
        },
        distinct: ["conversationId"],
        orderBy: { finishedAt: "asc" },
        take: 100,
      });
      expect(fixture.scheduled).toStrictEqual(["conversation-1", "conversation-2"]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("schedules nothing when no continuation has been pending long enough", () => {
    const fixture = sweepFixture([]);

    return Effect.gen(function* () {
      yield* SweepPendingTaskContinuations.run({}, Option.none());

      expect(fixture.scheduled).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });
});
