import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { memberServerMutators } from "#mutations/server/member";

describe("[zero.server] member.updateProfile", () => {
  it.effect(
    "sets missing names and schedules all user memberships for reindexing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        yield* db.user.update({
          where: { id: BRUNO_USER_ID },
          data: { firstName: null, lastName: null, name: "" },
        });

        yield* runMutator(memberServerMutators.updateProfile, {
          args: { firstName: "  Ada  ", lastName: "  Lovelace  " },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(
          yield* db.user.findUnique({
            where: { id: BRUNO_USER_ID },
            select: { firstName: true, lastName: true, name: true },
          }),
        ).toEqual({ firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace" });
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual({
          jobId: "sync-user-members-to-meilisearch",
          payload: { userId: BRUNO_USER_ID },
          idempotencyKey: undefined,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
            delay: 1000,
            deduplication: {
              id: `user-members:${BRUNO_USER_ID}`,
              ttl: 900,
              extend: true,
              replace: true,
            },
          },
        });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
