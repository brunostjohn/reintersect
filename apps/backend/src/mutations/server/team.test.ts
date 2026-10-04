import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { meilisearchTokenKey, RedisClientService } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit, ParseResult } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { teamServerMutators } from "#mutations/server/team";

describe("[zero.server] team.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: "not-a-valid-cuid",
            teamMemberId: createId(),
            slug: "valid-slug",
            name: "Test Team",
            emoji: "🚀",
            visibility: "private",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(expect.any(ParseResult.ParseError)));
        if (Exit.isFailure(mutatorResult)) {
          expect(mutatorResult.cause.toString()).toContain("Invalid cuid2 ID");
        }
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with invalid CUID for teamMemberId",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamMemberId: "not-a-valid-cuid",
            slug: "valid-slug",
            name: "Test Team",
            emoji: "🚀",
            visibility: "private",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(expect.any(ParseResult.ParseError)));
        if (Exit.isFailure(mutatorResult)) {
          expect(mutatorResult.cause.toString()).toContain("Invalid cuid2 ID");
        }
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with non-alphanumeric slug",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamMemberId: createId(),
            slug: "invalid slug!", // Contains space and special char
            name: "Test Team",
            emoji: "🚀",
            visibility: "private",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            mutatorResult,
            Exit.fail(
              new InvalidArgumentException({ message: "Invalid slug", argumentName: "slug" }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should trim slug and store trimmed value",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamMemberId: createId(),
            slug: "  trimmed-slug  ",
            name: "Trimmed Slug Team",
            emoji: "🚀",
            visibility: "private",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Equal.equals(mutatorResult, Exit.succeed(undefined))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with empty slug after trimming",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamMemberId: createId(),
            slug: "   ",
            name: "Empty Slug Team",
            emoji: "🚀",
            visibility: "private",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            mutatorResult,
            Exit.fail(
              new InvalidArgumentException({ message: "Invalid slug", argumentName: "slug" }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with invalid emoji",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamMemberId: createId(),
            slug: "valid-slug",
            name: "Test Team",
            emoji: "not-an-emoji",
            visibility: "private",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            mutatorResult,
            Exit.fail(
              new InvalidArgumentException({ message: "Invalid emoji", argumentName: "emoji" }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should schedule the activation marketing job on circle create",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamMemberId: createId(),
            slug: "activation-circle",
            name: "Activation Circle",
            emoji: "🚀",
            visibility: "private",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const activationJobs = jobs.filter(
          (job) => job.jobId === "record-user-activation-in-marketing",
        );

        expect(activationJobs).toHaveLength(1);
        expect(activationJobs[0]?.payload).toEqual({
          userId: BRUNO_USER_ID,
          milestone: "createdCircle",
        });
        expect(activationJobs[0]?.idempotencyKey).toBe(`activation-createdCircle-${BRUNO_USER_ID}`);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should persist an external circle and report it on circle_created",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const externalId = createId();
        const internalId = createId();
        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

        yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: externalId,
            teamMemberId: createId(),
            slug: "partners-external",
            name: "Partners",
            emoji: "🤝",
            visibility: "public",
            external: true,
          },
          ctx,
        });
        yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: internalId,
            teamMemberId: createId(),
            slug: "partners-internal",
            name: "Partners internal",
            emoji: "🤝",
            visibility: "private",
          },
          ctx,
        });

        const circles = yield* db.team.findMany({
          where: { id: { in: [externalId, internalId] } },
          select: { id: true, external: true },
          orderBy: { external: "desc" },
        });
        const created = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "circle_created",
        );

        expect(circles).toStrictEqual([
          { id: externalId, external: true },
          { id: internalId, external: false },
        ]);
        expect(created).toMatchObject([
          {
            properties: {
              target_circle_id: externalId,
              circle_visibility: "public",
              circle_external: true,
            },
          },
          {
            properties: {
              target_circle_id: internalId,
              circle_visibility: "private",
              circle_external: false,
            },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] team membership token invalidation", () => {
  it.effect(
    "invalidates implicitly provisioned members when creating a public circle",
    Effect.fn(
      function* () {
        const redis = yield* RedisClientService;
        const fabiaTokenKey = meilisearchTokenKey(FABIA_MEMBER_ID);
        const austinTokenKey = meilisearchTokenKey(AUSTIN_MEMBER_ID);

        yield* redis.set(fabiaTokenKey, "cached-token");
        yield* redis.set(austinTokenKey, "cached-token");

        yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamMemberId: createId(),
            slug: "public-token-invalidation",
            name: "Public Token Invalidation",
            emoji: "🚀",
            visibility: "public",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* redis.get(fabiaTokenKey)).toBeNull();
        expect(yield* redis.get(austinTokenKey)).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "invalidates every enabled member when a circle becomes public",
    Effect.fn(
      function* () {
        const redis = yield* RedisClientService;
        const fabiaTokenKey = meilisearchTokenKey(FABIA_MEMBER_ID);
        const austinTokenKey = meilisearchTokenKey(AUSTIN_MEMBER_ID);

        yield* redis.set(fabiaTokenKey, "cached-token");
        yield* redis.set(austinTokenKey, "cached-token");

        yield* runMutator(teamServerMutators.transitionToPublic, {
          args: { id: ALL_HANDS_TEAM_ID, createdAt: Date.now() },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* redis.get(fabiaTokenKey)).toBeNull();
        expect(yield* redis.get(austinTokenKey)).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "invalidates members removed when a public circle becomes private",
    Effect.fn(
      function* () {
        const redis = yield* RedisClientService;
        const teamId = createId();
        const fabiaTokenKey = meilisearchTokenKey(FABIA_MEMBER_ID);

        yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: teamId,
            teamMemberId: createId(),
            slug: "private-token-invalidation",
            name: "Private Token Invalidation",
            emoji: "🚀",
            visibility: "public",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        yield* redis.set(fabiaTokenKey, "cached-token");

        yield* runMutator(teamServerMutators.transitionToPrivate, {
          args: { id: teamId },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* redis.get(fabiaTokenKey)).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "cleans up circle notifications for members removed by a private transition",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;
        const teamId = createId();

        yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: teamId,
            teamMemberId: createId(),
            slug: "private-notification-cleanup",
            name: "Private Notification Cleanup",
            emoji: "🚀",
            visibility: "public",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        yield* runMutator(teamServerMutators.transitionToPrivate, {
          args: { id: teamId },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const cleanupJobs = (yield* backgroundJobs.getScheduledJobs).filter(
          (job) => job.jobId === "remove-circle-member-notifications",
        );

        expect(cleanupJobs).toEqual([
          expect.objectContaining({
            idempotencyKey: undefined,
            payload: {
              revocations: expect.arrayContaining([
                { teamId, memberId: FABIA_MEMBER_ID },
                { teamId, memberId: AUSTIN_MEMBER_ID },
              ]),
              revokedAt: expect.any(Number),
            },
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "invalidates enabled members when deleting a circle",
    Effect.fn(
      function* () {
        const redis = yield* RedisClientService;
        const fabiaTokenKey = meilisearchTokenKey(FABIA_MEMBER_ID);

        yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamMemberId: createId(),
            slug: "delete-token-invalidation",
            name: "Delete Token Invalidation",
            emoji: "🚀",
            visibility: "public",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        yield* redis.set(fabiaTokenKey, "cached-token");

        yield* runMutator(teamServerMutators.delete, {
          args: { slug: "delete-token-invalidation" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* redis.get(fabiaTokenKey)).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] team.updateDescription", () => {
  it.effect(
    "persists a circle description and schedules search synchronization",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const result = yield* runMutator(teamServerMutators.updateDescription, {
          args: { id: ALL_HANDS_TEAM_ID, description: "  Product decisions and context  " },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const team = yield* db.team.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });
        const jobs = yield* backgroundJobs.getScheduledJobs;
        const circleSyncJobs = jobs.filter((job) => job.jobId === "sync-circle-to-meilisearch");

        expect(team.description).toBe("Product decisions and context");
        expect(circleSyncJobs).toHaveLength(1);
        expect(circleSyncJobs[0]?.payload).toEqual({ teamId: ALL_HANDS_TEAM_ID });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
