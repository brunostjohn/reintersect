import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { revokeWorkspacePublicLinks } from "#publicLinks/revoke";
import {
  DECISION_LINK,
  POST_LINK,
  RevokeTestLayer,
  SWITCHED_OFF_AT,
  seedSharedPages,
} from "#publicLinks/revokeTestFixtures";
import { BackgroundJobsTest } from "#testFixtures/backgroundJobs";
import { CallSchedulingTest } from "#testFixtures/callScheduling";

const SCOPE = { organizationId: REINTERSECT_ORG_ID, sharedBefore: SWITCHED_OFF_AT };

const scheduledWork = Effect.gen(function* () {
  const backgroundJobs = yield* BackgroundJobsTest;
  const callScheduling = yield* CallSchedulingTest;

  const jobs = yield* backgroundJobs.getScheduledJobs;
  const calls = yield* callScheduling.getScheduled;

  return {
    revokes: Array.filter(jobs, ({ jobId }) => jobId === "revoke-workspace-public-links"),
    links: Array.flatMap(jobs, (job) =>
      job.jobId === "revalidate-public-links" ? job.payload.links : [],
    ),
    recaps: Array.filterMap(calls, (entry) =>
      entry.kind === "publicRecapRevalidation" ? Option.some(entry.options.callIds) : Option.none(),
    ),
  };
});

const QUEUED_REVOKE = {
  jobId: "revoke-workspace-public-links",
  payload: SCOPE,
  idempotencyKey: undefined,
  options: { attempts: 6, backoff: { type: "exponential", delay: 10_000, jitter: 0.2 } },
};

describe("revokeWorkspacePublicLinks", () => {
  it.effect(
    "while public links are off, refreshes every page shared before the switch and queues the delete",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedSharedPages;
        yield* db.organization.update({
          where: { id: REINTERSECT_ORG_ID },
          data: { publicLinksEnabled: false },
        });

        const revoked = yield* revokeWorkspacePublicLinks(SCOPE);
        const { revokes, links, recaps } = yield* scheduledWork;

        expect(revoked).toStrictEqual({ linkCount: 2, recapCount: 1 });
        expect(revokes).toStrictEqual([QUEUED_REVOKE]);
        expect(links).toHaveLength(2);
        expect(links).toEqual(expect.arrayContaining([POST_LINK, DECISION_LINK]));
        expect(recaps).toStrictEqual([["call-shared"]]);
        expect(yield* db.publicLink.count({ where: { organizationId: REINTERSECT_ORG_ID } })).toBe(
          3,
        );
      }).pipe(Effect.provide(RevokeTestLayer)),
  );

  it.effect("once public links are back on, only queues the delete of leftovers", () =>
    Effect.gen(function* () {
      yield* seedSharedPages;

      const revoked = yield* revokeWorkspacePublicLinks(SCOPE);
      const { revokes, links, recaps } = yield* scheduledWork;

      expect(revoked).toStrictEqual({ linkCount: 2, recapCount: 1 });
      expect(revokes).toStrictEqual([QUEUED_REVOKE]);
      expect(links).toStrictEqual([]);
      expect(recaps).toStrictEqual([]);
    }).pipe(Effect.provide(RevokeTestLayer)),
  );
});
