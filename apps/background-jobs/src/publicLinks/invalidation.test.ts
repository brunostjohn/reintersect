import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  invalidatePublicLinks,
  invalidateStoryPublicLinks,
  invalidateTeamPublicLinks,
} from "#publicLinks/invalidation";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const linksOf = (count: number) =>
  Array.map(Array.range(1, count), (index) => ({
    kind: "post" as const,
    token: `${index}`.padStart(43, "t"),
  }));

const revalidationJobs = Effect.map(
  Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) => getScheduledJobs),
  (scheduled) =>
    Array.filterMap(scheduled, (job) =>
      job.jobId === "revalidate-public-links" ? Option.some(job) : Option.none(),
    ),
);

describe("public link invalidation", () => {
  it.effect("schedules revalidation in batches of twenty with retries", () =>
    Effect.gen(function* () {
      const links = linksOf(45);

      yield* invalidatePublicLinks({ links });

      const jobs = yield* revalidationJobs;

      expect(Array.map(jobs, ({ payload }) => payload.links)).toEqual([
        links.slice(0, 20),
        links.slice(20, 40),
        links.slice(40),
      ]);
      expect(jobs[0]?.options).toEqual({
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
      });
    }).pipe(Effect.provide(BackgroundJobsTestLayer)),
  );

  it.effect("schedules nothing without links", () =>
    Effect.gen(function* () {
      yield* invalidatePublicLinks({ links: [] });

      expect(yield* revalidationJobs).toEqual([]);
    }).pipe(Effect.provide(BackgroundJobsTestLayer)),
  );

  it.effect(
    "refreshes a circle's links and the workspace's unbound story links, or only one sharer's",
    () => {
      const link = { kind: "decision", token: "D".repeat(43) } as const;
      const findMany = vi.fn(() => Effect.succeed([link]));
      const findUnique = vi.fn(() => Effect.succeed({ orgId: "org-1" }));
      const prisma = Layer.succeed(PrismaService, {
        publicLink: { findMany },
        team: { findUnique },
      } as never);
      const circleOrUnboundStory = {
        OR: [{ teamId: "team-1" }, { kind: "story", teamId: null, organizationId: "org-1" }],
      };

      return Effect.gen(function* () {
        yield* invalidateTeamPublicLinks({ teamId: "team-1" });
        yield* invalidateTeamPublicLinks({ teamId: "team-1", createdById: "member-1" });

        expect(findMany.mock.calls).toEqual([
          [{ where: circleOrUnboundStory, select: { kind: true, token: true } }],
          [
            {
              where: { ...circleOrUnboundStory, createdById: "member-1" },
              select: { kind: true, token: true },
            },
          ],
        ]);
        expect(Array.map(yield* revalidationJobs, ({ payload }) => payload.links)).toEqual([
          [link],
          [link],
        ]);
      }).pipe(Effect.provide(Layer.merge(prisma, BackgroundJobsTestLayer)));
    },
  );

  it.effect("refreshes a gone circle's own links only", () => {
    const findMany = vi.fn(() => Effect.succeed([]));
    const prisma = Layer.succeed(PrismaService, {
      publicLink: { findMany },
      team: { findUnique: () => Effect.succeed(null) },
    } as never);

    return Effect.gen(function* () {
      yield* invalidateTeamPublicLinks({ teamId: "team-gone" });

      expect(findMany.mock.calls).toEqual([
        [{ where: { OR: [{ teamId: "team-gone" }] }, select: { kind: true, token: true } }],
      ]);
    }).pipe(Effect.provide(Layer.merge(prisma, BackgroundJobsTestLayer)));
  });

  it.effect("refreshes a story's links once each, and asks nothing without stories", () => {
    const link = { kind: "story", token: "S".repeat(43) } as const;
    const findMany = vi.fn(() => Effect.succeed([link]));
    const prisma = Layer.succeed(PrismaService, { publicLink: { findMany } } as never);

    return Effect.gen(function* () {
      yield* invalidateStoryPublicLinks({ storyIds: ["story-1", "story-1", "story-2"] });
      yield* invalidateStoryPublicLinks({ storyIds: [] });

      expect(findMany.mock.calls).toEqual([
        [
          {
            where: { storyId: { in: ["story-1", "story-2"] }, kind: "story" },
            select: { kind: true, token: true },
          },
        ],
      ]);
      expect(Array.map(yield* revalidationJobs, ({ payload }) => payload.links)).toEqual([[link]]);
    }).pipe(Effect.provide(Layer.merge(prisma, BackgroundJobsTestLayer)));
  });
});
