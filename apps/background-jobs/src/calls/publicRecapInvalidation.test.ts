import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { cachePublicRecapChrome, publicRecapChromeKey } from "@reintersect/effect/calls";
import {
  PUBLIC_RECAP_CHROME_FIXTURE,
  RedisTestLayer,
  runRedisCommand,
} from "@reintersect/effect/test";
import { Array, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  CALL_WITH_PUBLIC_PAGE,
  invalidateCallPublicPages,
  invalidatePublicRecaps,
} from "#calls/publicRecapInvalidation";
import {
  invalidateUserPublicPages,
  invalidateWorkspacePublicPages,
} from "#publicLinks/invalidation";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { CallSchedulingTest, CallSchedulingTestLayer } from "#testFixtures/callScheduling";

const ORGANIZATION_ID = "org-acme";

const callIdsOf = (count: number) => Array.map(Array.range(1, count), (index) => `call-${index}`);

const POST_LINK = { kind: "post", token: "P".repeat(43) } as const;

const CHAT_LINK = { kind: "agentChat", token: "C".repeat(43) } as const;

const revalidatedLinks = Effect.map(
  Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) => getScheduledJobs),
  (scheduled) =>
    Array.filterMap(scheduled, (job) =>
      job.jobId === "revalidate-public-links" ? Option.some(job.payload.links) : Option.none(),
    ),
);

const revalidatedBatches = Effect.map(
  Effect.flatMap(CallSchedulingTest, ({ getScheduled }) => getScheduled),
  (scheduled) =>
    Array.filterMap(scheduled, (entry) =>
      entry.kind === "publicRecapRevalidation" ? Option.some(entry.options.callIds) : Option.none(),
    ),
);

describe("public recap invalidation", () => {
  it.effect("evicts every call and schedules revalidation in batches of twenty", () =>
    Effect.gen(function* () {
      const callIds = callIdsOf(45);

      yield* Effect.forEach(Array.take(callIds, 2), (callId) =>
        cachePublicRecapChrome({ callId, chrome: PUBLIC_RECAP_CHROME_FIXTURE }),
      );
      yield* invalidatePublicRecaps({ callIds, delayMs: 30_000 });

      const remaining = yield* runRedisCommand((redis) =>
        redis.exists(...Array.map(Array.take(callIds, 2), publicRecapChromeKey)),
      );

      expect(remaining).toBe(0);
      expect(yield* revalidatedBatches).toEqual([
        callIds.slice(0, 20),
        callIds.slice(20, 40),
        callIds.slice(40),
      ]);
    }).pipe(Effect.provide(Layer.mergeAll(RedisTestLayer, CallSchedulingTestLayer))),
  );

  it.effect("schedules nothing for an empty batch", () =>
    Effect.gen(function* () {
      yield* invalidatePublicRecaps({ callIds: [] });

      expect(yield* revalidatedBatches).toEqual([]);
    }).pipe(Effect.provide(Layer.mergeAll(RedisTestLayer, CallSchedulingTestLayer))),
  );

  it.effect("refreshes the workspace's shared recaps, invite pages and links", () => {
    const findMany = vi.fn(() => Effect.succeed([{ id: "call-shared" }, { id: "call-invited" }]));
    const links = vi.fn(() => Effect.succeed([POST_LINK, CHAT_LINK]));
    const prisma = Layer.succeed(PrismaService, {
      call: { findMany },
      publicLink: { findMany: links },
    } as never);

    return Effect.gen(function* () {
      yield* invalidateWorkspacePublicPages(ORGANIZATION_ID);

      expect(findMany).toHaveBeenCalledWith({
        where: { organizationId: ORGANIZATION_ID, ...CALL_WITH_PUBLIC_PAGE },
        select: { id: true },
      });
      expect(CALL_WITH_PUBLIC_PAGE).toEqual({
        OR: [
          {
            status: "ended",
            OR: [
              { recapShareToken: { not: null } },
              { invites: { some: { recapTokenHash: { not: null } } } },
            ],
          },
          { invites: { some: { tokenHash: { not: null } } } },
        ],
      });
      expect(yield* revalidatedBatches).toEqual([["call-shared", "call-invited"]]);
      expect(links).toHaveBeenCalledWith({
        where: { organizationId: ORGANIZATION_ID },
        select: { kind: true, token: true },
      });
      expect(yield* revalidatedLinks).toEqual([[POST_LINK, CHAT_LINK]]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(prisma, RedisTestLayer, CallSchedulingTestLayer, BackgroundJobsTestLayer),
      ),
    );
  });

  it.effect("refreshes a user's shared recaps, the invite pages they sent and their links", () => {
    const participations = vi.fn(() =>
      Effect.succeed([{ callId: "call-attended" }, { callId: "call-both" }]),
    );
    const invitations = vi.fn(() =>
      Effect.succeed([{ callId: "call-both" }, { callId: "call-invited" }]),
    );
    const links = vi.fn(() => Effect.succeed([POST_LINK]));
    const prisma = Layer.succeed(PrismaService, {
      callParticipant: { findMany: participations },
      callInvite: { findMany: invitations },
      publicLink: { findMany: links },
    } as never);

    return Effect.gen(function* () {
      yield* invalidateUserPublicPages("user-ada");

      expect(invitations).toHaveBeenCalledWith({
        where: { invitedBy: { userId: "user-ada" }, tokenHash: { not: null } },
        select: { callId: true },
        distinct: ["callId"],
      });
      expect(yield* revalidatedBatches).toEqual([["call-attended", "call-both", "call-invited"]]);
      expect(links).toHaveBeenCalledWith({
        where: { createdBy: { userId: "user-ada" } },
        select: { kind: true, token: true },
      });
      expect(yield* revalidatedLinks).toEqual([[POST_LINK]]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(prisma, RedisTestLayer, CallSchedulingTestLayer, BackgroundJobsTestLayer),
      ),
    );
  });

  it.effect("refreshes a call only when it exposes a public page", () => {
    const counts = [0, 1];
    const count = vi.fn(() => Effect.succeed(counts.shift() ?? 0));
    const prisma = Layer.succeed(PrismaService, { call: { count } } as never);

    return Effect.gen(function* () {
      yield* invalidateCallPublicPages("call-private");
      yield* invalidateCallPublicPages("call-invited");

      expect(count).toHaveBeenLastCalledWith({
        where: { id: "call-invited", ...CALL_WITH_PUBLIC_PAGE },
      });
      expect(yield* revalidatedBatches).toEqual([["call-invited"]]);
    }).pipe(Effect.provide(Layer.mergeAll(prisma, RedisTestLayer, CallSchedulingTestLayer)));
  });
});
