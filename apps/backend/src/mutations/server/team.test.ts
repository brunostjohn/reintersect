import { beforeEach, describe, expect, it } from "@effect/vitest";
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
import { CircleKindLockedByConnectionError } from "@reintersect/effect/errors";
import { meilisearchTokenKey, RedisClientService } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { observeRedisPublications } from "@reintersect/effect/test/redis";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Cause, Effect, Equal, Exit, Option, ParseResult } from "effect";
import { vi } from "vitest";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { STORY_ACCESS_CHANNEL } from "#collab/auth/publish";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  seedHostCircle,
  seedHostConnection,
  seedSlackPeer,
} from "#connect/testFixtures";
import { teamServerMutators } from "#mutations/server/team";

const flag = vi.hoisted(() => ({ enabled: true }));

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(flag.enabled) };
});

beforeEach(() => {
  flag.enabled = true;
});

describe("[zero.server] team.create", () => {
  it.effect(
    "records the newly allocated circle instead of the circle occupying its requested slug",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const id = createId();
        yield* runMutator(teamServerMutators.create, {
          args: {
            id,
            teamMemberId: createId(),
            slug: "bruno-only",
            slugSuffixes: ["k7", "m2p9"],
            name: "Another circle",
            emoji: "🌍",
            visibility: "private",
            external: true,
            createdAt: Date.now(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* db.team.findUniqueOrThrow({ where: { id } })).toMatchObject({
          slug: "bruno-only-k7",
          external: true,
        });
        const created = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "circle_created",
        );
        expect(created).toHaveLength(1);
        expect(created[0]?.properties).toMatchObject({ target_circle_id: id });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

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
              circle_kind: "chat",
            },
          },
          {
            properties: {
              target_circle_id: internalId,
              circle_visibility: "private",
              circle_external: false,
              circle_kind: "chat",
            },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should create the kind it is asked for and report it on circle_created",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const chatId = createId();
        const postsId = createId();
        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

        yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: chatId,
            teamMemberId: createId(),
            slug: "kind-server-chat",
            name: "Kind chat",
            emoji: "💬",
            visibility: "private",
            kind: "chat",
          },
          ctx,
        });
        yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: postsId,
            teamMemberId: createId(),
            slug: "kind-server-posts",
            name: "Kind posts",
            emoji: "📋",
            visibility: "private",
            kind: "posts",
          },
          ctx,
        });

        const circles = yield* db.team.findMany({
          where: { id: { in: [chatId, postsId] } },
          select: { id: true, kind: true },
          orderBy: { slug: "asc" },
        });
        const created = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "circle_created",
        );

        expect(circles).toStrictEqual([
          { id: chatId, kind: "chat" },
          { id: postsId, kind: "posts" },
        ]);
        expect(created).toMatchObject([
          { properties: { target_circle_id: chatId, circle_kind: "chat" } },
          { properties: { target_circle_id: postsId, circle_kind: "posts" } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should refuse an external circle of any kind but chat",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const chatId = createId();
        const postsId = createId();
        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

        yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: chatId,
            teamMemberId: createId(),
            slug: "kind-external-chat",
            name: "Kind external chat",
            emoji: "🤝",
            visibility: "private",
            external: true,
            kind: "chat",
          },
          ctx,
        });
        const refused = yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: postsId,
            teamMemberId: createId(),
            slug: "kind-external-posts",
            name: "Kind external posts",
            emoji: "🤝",
            visibility: "private",
            external: true,
            kind: "posts",
          },
          ctx,
        }).pipe(Effect.exit);

        const circles = yield* db.team.findMany({
          where: { id: { in: [chatId, postsId] } },
          select: { id: true, external: true, kind: true },
        });
        const created = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "circle_created",
        );

        expect(
          Equal.equals(
            refused,
            Exit.fail(
              new InvalidArgumentException({
                message: "External circles are always chat circles",
                argumentName: "kind",
              }),
            ),
          ),
        ).toBe(true);
        expect(circles).toStrictEqual([{ id: chatId, external: true, kind: "chat" }]);
        expect(created).toMatchObject([
          { properties: { target_circle_id: chatId, circle_external: true, circle_kind: "chat" } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should keep creating chat circles and refuse another kind while circle chat is off",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const defaultId = createId();
        const postsId = createId();
        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

        flag.enabled = false;

        yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: defaultId,
            teamMemberId: createId(),
            slug: "kind-flag-off-default",
            name: "Kind default",
            emoji: "💬",
            visibility: "private",
          },
          ctx,
        });
        const refused = yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: postsId,
            teamMemberId: createId(),
            slug: "kind-flag-off-posts",
            name: "Kind posts",
            emoji: "📋",
            visibility: "private",
            kind: "posts",
          },
          ctx,
        }).pipe(Effect.exit);

        const circles = yield* db.team.findMany({
          where: { id: { in: [defaultId, postsId] } },
          select: { id: true, kind: true },
        });
        const created = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "circle_created",
        );

        expect(
          Exit.match(refused, {
            onSuccess: () => null,
            onFailure: (cause) => Option.getOrNull(Cause.failureOption(cause)),
          }),
        ).toMatchObject({
          _tag: "CircleChatUnavailableError",
          teamId: postsId,
          reason: "disabled",
        });
        expect(circles).toStrictEqual([{ id: defaultId, kind: "chat" }]);
        expect(created).toMatchObject([
          { properties: { target_circle_id: defaultId, circle_kind: "chat" } },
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

describe("[zero.server] team story access", () => {
  it.effect(
    "publishes a story access change for the circle once it turns private",
    Effect.fn(
      function* () {
        const teamId = createId();
        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

        yield* runMutator(teamServerMutators.create, {
          args: {
            createdAt: Date.now(),
            id: teamId,
            teamMemberId: createId(),
            slug: "private-story-access",
            name: "Private Story Access",
            emoji: "🚀",
            visibility: "public",
          },
          ctx,
        });

        const { publications } = yield* observeRedisPublications({
          operation: runMutator(teamServerMutators.transitionToPrivate, {
            args: { id: teamId },
            ctx,
          }),
        });

        expect(
          publications
            .filter(({ channel }) => channel === STORY_ACCESS_CHANNEL)
            .map(({ message }) => JSON.parse(message)),
        ).toStrictEqual([{ _tag: "team", teamId }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] team.delete", () => {
  const bruno = {
    memberId: BRUNO_MEMBER_ID,
    orgId: REINTERSECT_ORG_ID,
    userId: BRUNO_USER_ID,
  };

  it.effect(
    "deletes a circle with a live chat peer and sweeps its peers after commit",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
        const connectionId = yield* seedHostConnection(teamId);
        const { slug } = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });

        yield* seedSlackPeer({ connectionId });

        const result = yield* runMutator(teamServerMutators.delete, {
          args: { slug },
          ctx: bruno,
        }).pipe(Effect.exit);

        const team = yield* db.team.findUnique({ where: { id: teamId } });
        const peers = yield* db.teamConnectionPeer.findMany({ where: { connectionId } });
        const jobs = yield* backgroundJobs.getScheduledJobs;

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(team).toBeNull();
        expect(peers, "peers are never hard-deleted").toHaveLength(2);
        expect(peers.find(({ role }) => role === "host")?.teamId).toBeNull();
        expect(jobs).toContainEqual(
          expect.objectContaining({
            jobId: "connect-gone-sweep",
            payload: {},
            idempotencyKey: teamId,
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "does not sweep connect peers when the circle was never connected",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
        const { slug } = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });

        const result = yield* runMutator(teamServerMutators.delete, {
          args: { slug },
          ctx: bruno,
        }).pipe(Effect.exit);

        const jobs = yield* backgroundJobs.getScheduledJobs;

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(jobs.filter(({ jobId }) => jobId === "connect-gone-sweep")).toEqual([]);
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

describe("[zero.server] team.setJoinPolicy", () => {
  it.effect(
    "captures one circle_join_policy_changed per real change",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bruno = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { visibility: "public" } });

        yield* runMutator(teamServerMutators.setJoinPolicy, {
          args: { teamId: ALL_HANDS_TEAM_ID, joinPolicy: "default" },
          ctx: bruno,
        });
        yield* runMutator(teamServerMutators.setJoinPolicy, {
          args: { teamId: ALL_HANDS_TEAM_ID, joinPolicy: "default" },
          ctx: bruno,
        });

        const posthog = yield* PosthogTest;
        const captures = yield* posthog.getCapturedEvents;
        const changes = captures.filter(({ event }) => event === "circle_join_policy_changed");

        expect(changes).toHaveLength(1);
        expect(changes[0]?.properties).toMatchObject({
          from_policy: "open",
          to_policy: "default",
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] team.setKind", () => {
  const bruno = {
    memberId: BRUNO_MEMBER_ID,
    orgId: REINTERSECT_ORG_ID,
    userId: BRUNO_USER_ID,
  };

  const kindChanges = Effect.flatMap(PosthogTest, (posthog) =>
    Effect.map(posthog.getCapturedEvents, (captures) =>
      captures.filter(({ event }) => event === "circle_kind_changed"),
    ),
  );

  it.effect(
    "refuses chat for a circle connected to a forum channel and captures nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
        const connectionId = yield* seedHostConnection(teamId);

        yield* db.team.update({ where: { id: teamId }, data: { kind: "posts" } });
        yield* db.teamConnectionPeer.create({
          data: {
            connectionId,
            kind: "discord",
            role: "peer",
            status: "active",
            chatChannelKind: "forum",
            displayName: "#launch-forum",
          },
        });

        const result = yield* runMutator(teamServerMutators.setKind, {
          args: { teamId, kind: "chat" },
          ctx: bruno,
        }).pipe(Effect.exit);

        const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new CircleKindLockedByConnectionError({
                teamId,
                requiredKind: "posts",
                message: "Forum and media channels need a conversations circle",
              }),
            ),
          ),
        ).toBe(true);
        expect(team.kind).toBe("posts");
        expect(yield* kindChanges).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses conversations only while a text channel is live, then allows it once it leaves",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
        const connectionId = yield* seedHostConnection(teamId);
        const slackPeerId = yield* seedSlackPeer({ connectionId });
        const setPosts = runMutator(teamServerMutators.setKind, {
          args: { teamId, kind: "posts" },
          ctx: bruno,
        }).pipe(Effect.exit);

        const whileLive = yield* setPosts;
        const kindWhileLive = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });

        yield* db.teamConnectionPeer.update({
          where: { id: slackPeerId },
          data: { status: "disconnected" },
        });

        const afterLeaving = yield* setPosts;
        const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });

        expect(
          Equal.equals(
            whileLive,
            Exit.fail(
              new CircleKindLockedByConnectionError({
                teamId,
                requiredKind: "chat",
                message: "Connected circles stay chat while the connection is live",
              }),
            ),
          ),
        ).toBe(true);
        expect(kindWhileLive.kind).toBe("chat");
        expect(Exit.isSuccess(afterLeaving)).toBe(true);
        expect(team.kind).toBe("posts");
        expect(yield* kindChanges).toMatchObject([
          { properties: { from_kind: "chat", to_kind: "posts", via: "settings" } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures one circle_kind_changed from settings per real change",
    Effect.fn(
      function* () {
        yield* runMutator(teamServerMutators.setKind, {
          args: { teamId: ALL_HANDS_TEAM_ID, kind: "posts" },
          ctx: bruno,
        });
        yield* runMutator(teamServerMutators.setKind, {
          args: { teamId: ALL_HANDS_TEAM_ID, kind: "posts" },
          ctx: bruno,
        });

        const changes = yield* kindChanges;

        expect(changes).toHaveLength(1);
        expect(changes[0]?.properties).toMatchObject({
          from_kind: "chat",
          to_kind: "posts",
          via: "settings",
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] team.updateEmoji", () => {
  it.effect(
    "stores the emoji, resyncs search and captures one circle_emoji_changed per real change",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const bruno = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        yield* runMutator(teamServerMutators.updateEmoji, {
          args: { id: ALL_HANDS_TEAM_ID, emoji: "🧭" },
          ctx: bruno,
        });
        yield* runMutator(teamServerMutators.updateEmoji, {
          args: { id: ALL_HANDS_TEAM_ID, emoji: "🧭" },
          ctx: bruno,
        });

        const team = yield* db.team.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });
        const jobs = yield* backgroundJobs.getScheduledJobs;
        const circleSyncJobs = jobs.filter((job) => job.jobId === "sync-circle-to-meilisearch");
        const captures = yield* posthog.getCapturedEvents;
        const changes = captures.filter(({ event }) => event === "circle_emoji_changed");

        expect(team.emoji).toBe("🧭");
        expect(circleSyncJobs).toHaveLength(1);
        expect(changes).toHaveLength(1);
        expect(changes[0]?.properties).toMatchObject({ target_circle_id: ALL_HANDS_TEAM_ID });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects text that is not exactly one emoji",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const before = yield* db.team.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });

        const result = yield* runMutator(teamServerMutators.updateEmoji, {
          args: { id: ALL_HANDS_TEAM_ID, emoji: "🚀🚀" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        const after = yield* db.team.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({ message: "Invalid emoji", argumentName: "emoji" }),
            ),
          ),
        ).toBe(true);
        expect(after.emoji).toBe(before.emoji);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
