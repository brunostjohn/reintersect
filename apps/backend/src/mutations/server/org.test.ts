import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { generateShareToken, verifyRecapToken } from "@reintersect/effect/calls";
import { makeRedisKeyValueStoreKey, meilisearchTokenKey } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { observeRedisPublications } from "@reintersect/effect/test/redis";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit } from "effect";
import { vi } from "vitest";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { betterAuthOrganizationCacheKey } from "#billing/subscriptions";
import { STORY_ACCESS_CHANNEL } from "#collab/auth/publish";
import { orgAndMemberCacheKey } from "#middleware/org/cache";
import { orgServerMutators } from "#mutations/server/org";
import { seedCall } from "#routes/calls/callTestFixtures";

vi.mock("#db", () => ({ drizzle: {} }));

describe("[zero.server] org.setMemberRole", () => {
  it.effect(
    "invalidates only the changed member's authorization cache on promotion and demotion",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;

        const targetKey = makeRedisKeyValueStoreKey(
          orgAndMemberCacheKey(REINTERSECT_ORG_ID, AUSTIN_USER_ID),
        );
        const authKey = betterAuthOrganizationCacheKey(AUSTIN_USER_ID, REINTERSECT_ORG_ID);
        const otherKey = makeRedisKeyValueStoreKey(
          orgAndMemberCacheKey(REINTERSECT_ORG_ID, BRUNO_USER_ID),
        );

        yield* redis.set(otherKey, "other member");
        yield* Effect.forEach(["member", "admin"], (role) =>
          Effect.gen(function* () {
            yield* redis.set(targetKey, "stale membership");
            yield* redis.set(authKey, "stale authorization");
            yield* runMutator(orgServerMutators.setMemberRole, {
              args: { memberId: AUSTIN_MEMBER_ID, role },
              ctx: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
            });

            const updated = yield* db.member.findUniqueOrThrow({ where: { id: AUSTIN_MEMBER_ID } });

            expect(updated.role).toBe(role);
            expect(yield* redis.has(targetKey)).toBe(false);
            expect(yield* redis.has(authKey)).toBe(false);
            expect(yield* redis.has(otherKey)).toBe(true);
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "preserves the authorization cache when the role change is rejected",
    Effect.fn(
      function* () {
        const redis = yield* RedisClientService;

        const key = makeRedisKeyValueStoreKey(
          orgAndMemberCacheKey(REINTERSECT_ORG_ID, BRUNO_USER_ID),
        );

        yield* redis.set(key, "owner membership");

        const result = yield* runMutator(orgServerMutators.setMemberRole, {
          args: { memberId: BRUNO_MEMBER_ID, role: "member" },
          ctx: { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(yield* redis.has(key)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] org.removeMember", () => {
  it.effect(
    "schedules ownership reconciliation and notification cleanup after removal",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;
        const db = yield* PrismaService;

        const removedMemberId = createId();
        const soleOwnerTeamId = createId();

        const removedUser = yield* db.user.create({
          data: {
            id: createId(),
            name: "Removed Owner",
            email: `removed-owner-${removedMemberId}@test.com`,
            emailVerified: true,
            firstName: "Removed",
            lastName: "Owner",
          },
        });

        yield* db.member.create({
          data: {
            id: removedMemberId,
            userId: removedUser.id,
            organizationId: REINTERSECT_ORG_ID,
            role: "member",
          },
        });

        yield* db.team.create({
          data: {
            id: soleOwnerTeamId,
            name: "Removed owner's circle",
            emoji: "🗑️",
            slug: `removed-owner-${soleOwnerTeamId}`,
            orgId: REINTERSECT_ORG_ID,
            teamMembers: {
              create: { id: createId(), memberId: removedMemberId, role: "owner" },
            },
          },
        });

        yield* runMutator(orgServerMutators.removeMember, {
          args: { memberId: removedMemberId },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "remove-workspace-member-notifications",
            idempotencyKey: expect.stringContaining(removedMemberId),
            payload: { memberId: removedMemberId, revokedAt: expect.any(Number) },
          }),
        );
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "forget-removed-member-voice",
            idempotencyKey: expect.stringContaining(removedMemberId),
            payload: { memberId: removedMemberId },
          }),
        );
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "reconcile-deactivated-member-ownership",
            idempotencyKey: expect.stringContaining(removedMemberId),
            payload: {
              memberId: removedMemberId,
              orgId: REINTERSECT_ORG_ID,
              teamIds: [soleOwnerTeamId],
            },
            options: {
              attempts: 3,
              backoff: { delay: 1000, type: "exponential" },
            },
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] org.removeMember public links", () => {
  it.effect(
    "revalidates the removed member's public links and nobody else's",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;
        const db = yield* PrismaService;

        const removedToken = createId();
        const link = {
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
          title: "Launch retro",
          snapshotAt: new Date(),
        };

        yield* db.publicLink.createMany({
          data: [
            { ...link, kind: "post", token: removedToken, createdById: FABIA_MEMBER_ID },
            {
              ...link,
              kind: "decision",
              token: createId(),
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              createdById: AUSTIN_MEMBER_ID,
            },
          ],
        });
        yield* runMutator(orgServerMutators.removeMember, {
          args: { memberId: FABIA_MEMBER_ID },
          ctx: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
        });

        const revalidations = (yield* backgroundJobs.getScheduledJobs).flatMap((job) =>
          job.jobId === "revalidate-public-links" ? job.payload.links : [],
        );

        expect(revalidations.map(({ token }) => token)).toStrictEqual([removedToken]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] org.removeMember story access", () => {
  it.effect(
    "publishes a story access change for the deactivated member once the removal commits",
    Effect.fn(
      function* () {
        const { publications } = yield* observeRedisPublications({
          operation: runMutator(orgServerMutators.removeMember, {
            args: { memberId: FABIA_MEMBER_ID },
            ctx: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
          }),
        });

        expect(
          publications
            .filter(({ channel }) => channel === STORY_ACCESS_CHANNEL)
            .map(({ message }) => JSON.parse(message)),
        ).toStrictEqual([{ _tag: "member", memberId: FABIA_MEMBER_ID }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] org.removeMember cached access", () => {
  it.effect(
    "evicts only the removed member's search token and membership once the removal commits",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;

        const tokenKey = meilisearchTokenKey(FABIA_MEMBER_ID);
        const membershipKey = makeRedisKeyValueStoreKey(
          orgAndMemberCacheKey(REINTERSECT_ORG_ID, FABIA_USER_ID),
        );
        const otherTokenKey = meilisearchTokenKey(AUSTIN_MEMBER_ID);
        const otherMembershipKey = makeRedisKeyValueStoreKey(
          orgAndMemberCacheKey(REINTERSECT_ORG_ID, AUSTIN_USER_ID),
        );

        yield* Effect.forEach(
          [tokenKey, membershipKey, otherTokenKey, otherMembershipKey],
          (key) => redis.set(key, "cached"),
          { discard: true },
        );
        yield* runMutator(orgServerMutators.removeMember, {
          args: { memberId: FABIA_MEMBER_ID },
          ctx: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
        });

        const removed = yield* db.member.findUniqueOrThrow({ where: { id: FABIA_MEMBER_ID } });

        expect(removed.deactivated).toBe(true);
        expect(yield* redis.has(tokenKey)).toBe(false);
        expect(yield* redis.has(membershipKey)).toBe(false);
        expect(yield* redis.has(otherTokenKey)).toBe(true);
        expect(yield* redis.has(otherMembershipKey)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] org.update", () => {
  const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

  it.effect(
    "refreshes the workspace's shared and guest recaps after a rename, not an unchanged name",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;
        const db = yield* PrismaService;

        const sharedCallId = createId();
        const guestCallId = createId();
        const privateCallId = createId();

        yield* Effect.forEach([sharedCallId, guestCallId, privateCallId], (callId) =>
          seedCall({ callId, status: "ended" }),
        );
        yield* db.call.update({
          where: { id: sharedCallId },
          data: { recapShareToken: createId() },
        });
        yield* db.callInvite.create({
          data: {
            callId: guestCallId,
            email: `guest-${guestCallId}@example.com`,
            invitedById: BRUNO_MEMBER_ID,
            recapTokenHash: createId(),
          },
        });

        const { name } = yield* db.organization.findUniqueOrThrow({
          where: { id: REINTERSECT_ORG_ID },
        });
        const revalidations = Effect.map(backgroundJobs.getScheduledJobs, (scheduled) =>
          scheduled.filter(({ jobId }) => jobId === "revalidate-public-recaps"),
        );

        yield* runMutator(orgServerMutators.update, { args: { name }, ctx });

        const unchanged = yield* revalidations;

        yield* runMutator(orgServerMutators.update, { args: { name: `${name} Labs` }, ctx });

        const renamed = yield* revalidations;

        expect(unchanged).toEqual([]);
        expect(renamed).toHaveLength(1);
        expect(renamed[0]?.payload).toEqual({
          callIds: expect.arrayContaining([sharedCallId, guestCallId]),
        });
        expect(renamed[0]?.payload).not.toEqual({
          callIds: expect.arrayContaining([privateCallId]),
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] org.setCallSetting", () => {
  const adminCtx = {
    memberId: AUSTIN_MEMBER_ID,
    orgId: REINTERSECT_ORG_ID,
    userId: AUSTIN_USER_ID,
  };

  const callSettingEvents = Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    const captured = yield* posthog.getCapturedEvents;

    return captured.filter(({ event }) => event === "workspace_calls_settings_changed");
  });

  it.effect(
    "captures the change after the write commits, and nothing for a write that changes nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(orgServerMutators.setCallSetting, {
          args: { setting: "consistency_checks", enabled: false },
          ctx: adminCtx,
        });

        const unchanged = yield* callSettingEvents;

        yield* runMutator(orgServerMutators.setCallSetting, {
          args: { setting: "recap_emails", enabled: true },
          ctx: adminCtx,
        });

        const organization = yield* db.organization.findUniqueOrThrow({
          where: { id: REINTERSECT_ORG_ID },
          select: { callRecapEmailsToGuests: true, callConsistencyChecks: true },
        });
        const changed = yield* callSettingEvents;

        expect(unchanged).toStrictEqual([]);
        expect(organization).toStrictEqual({
          callRecapEmailsToGuests: true,
          callConsistencyChecks: false,
        });
        expect(changed).toHaveLength(1);
        expect(changed[0]?.properties).toMatchObject({ setting: "recap_emails", enabled: true });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses members who are not admins or owners without writing or capturing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const result = yield* runMutator(orgServerMutators.setCallSetting, {
          args: { setting: "consistency_checks", enabled: true },
          ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
        }).pipe(Effect.exit);

        const organization = yield* db.organization.findUniqueOrThrow({
          where: { id: REINTERSECT_ORG_ID },
          select: { callConsistencyChecks: true },
        });

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new NotAllowedException({
                message: "Only workspace admins and owners can change call settings.",
              }),
            ),
          ),
        ).toBe(true);
        expect(organization.callConsistencyChecks).toBe(false);
        expect(yield* callSettingEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] org.setAgentChatAutoShare", () => {
  const adminCtx = {
    memberId: AUSTIN_MEMBER_ID,
    orgId: REINTERSECT_ORG_ID,
    userId: AUSTIN_USER_ID,
  };

  const autoShareEvents = Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    const captured = yield* posthog.getCapturedEvents;

    return captured.filter(({ event }) => event === "workspace_agent_chat_auto_share_changed");
  });

  it.effect(
    "captures turning sharing on and off, and nothing for a repeated choice",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamId = createId();

        yield* db.team.create({
          data: {
            id: teamId,
            name: "Everyone",
            emoji: "🌍",
            slug: `everyone-${teamId}`,
            orgId: REINTERSECT_ORG_ID,
            visibility: "public",
          },
        });

        yield* runMutator(orgServerMutators.setAgentChatAutoShare, {
          args: { teamId },
          ctx: adminCtx,
        });
        yield* runMutator(orgServerMutators.setAgentChatAutoShare, {
          args: { teamId },
          ctx: adminCtx,
        });
        yield* runMutator(orgServerMutators.setAgentChatAutoShare, {
          args: { teamId: null },
          ctx: adminCtx,
        });

        const events = yield* autoShareEvents;

        expect(events.map(({ properties }) => properties)).toMatchObject([
          { enabled: true, target_circle_id: teamId },
          { enabled: false, target_circle_id: null },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] org.setPublicLinksEnabled", () => {
  const adminCtx = {
    memberId: AUSTIN_MEMBER_ID,
    orgId: REINTERSECT_ORG_ID,
    userId: AUSTIN_USER_ID,
  };

  const publicLinkEvents = Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    const captured = yield* posthog.getCapturedEvents;

    return captured
      .filter(({ event }) => event === "workspace_public_links_changed")
      .map(({ properties }) => properties);
  });

  const seedSharedWork = Effect.gen(function* () {
    const db = yield* PrismaService;

    const callId = createId();
    const postToken = createId();
    const decisionToken = createId();
    const recapToken = yield* generateShareToken;
    const link = {
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      title: "Launch retro",
      snapshotAt: new Date(),
      createdById: FABIA_MEMBER_ID,
    };

    yield* db.publicLink.createMany({
      data: [
        { ...link, kind: "post", token: postToken },
        { ...link, kind: "decision", token: decisionToken },
      ],
    });
    yield* seedCall({ callId, status: "ended" });
    yield* db.call.update({
      where: { id: callId },
      data: { recapShareToken: recapToken, recapSharedAt: new Date() },
    });

    return { callId, recapToken };
  });

  const recapRefusal = (token: string) =>
    verifyRecapToken({ token, nowMs: Date.now() }).pipe(
      Effect.as("served"),
      Effect.catchTag("CallRecapUnavailableError", ({ reason }) => Effect.succeed(reason)),
    );

  const scheduledRevokes = Effect.gen(function* () {
    const backgroundJobs = yield* BackgroundJobsTest;

    const scheduled = yield* backgroundJobs.getScheduledJobs;

    return scheduled.flatMap((job) =>
      job.jobId === "revoke-workspace-public-links" ? [{ ...job.payload, ...job.options }] : [],
    );
  });

  it.effect(
    "switching off queues a retried revoke of everything shared so far, refuses recaps at once and captures the counts",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { recapToken } = yield* seedSharedWork;
        const sharedRecaps = { organizationId: REINTERSECT_ORG_ID, recapShareToken: { not: null } };
        const recapCount = yield* db.call.count({ where: sharedRecaps });
        const before = yield* recapRefusal(recapToken);
        const switchedAt = Date.now();

        yield* runMutator(orgServerMutators.setPublicLinksEnabled, {
          args: { enabled: false },
          ctx: adminCtx,
        });

        const organization = yield* db.organization.findUniqueOrThrow({
          where: { id: REINTERSECT_ORG_ID },
          select: { publicLinksEnabled: true },
        });
        const revokes = yield* scheduledRevokes;

        expect(organization.publicLinksEnabled).toBe(false);
        expect(before).toBe("notReady");
        expect(yield* recapRefusal(recapToken)).toBe("unknown");
        expect(revokes).toMatchObject([
          {
            organizationId: REINTERSECT_ORG_ID,
            attempts: 6,
            backoff: { type: "exponential", jitter: 0.2 },
          },
        ]);
        expect(revokes[0]?.sharedBefore.getTime()).toBeGreaterThanOrEqual(switchedAt);
        expect(yield* publicLinkEvents).toMatchObject([
          { enabled: false, revoked_link_count: 2, revoked_recap_count: recapCount },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "switching back on sweeps anything left from before and captures zero counts once",
    Effect.fn(
      function* () {
        yield* seedSharedWork;

        yield* runMutator(orgServerMutators.setPublicLinksEnabled, {
          args: { enabled: false },
          ctx: adminCtx,
        });
        yield* runMutator(orgServerMutators.setPublicLinksEnabled, {
          args: { enabled: true },
          ctx: adminCtx,
        });
        yield* runMutator(orgServerMutators.setPublicLinksEnabled, {
          args: { enabled: true },
          ctx: adminCtx,
        });

        const revokes = yield* scheduledRevokes;
        const events = yield* publicLinkEvents;
        const [switchedOff, switchedOn] = revokes.map(({ sharedBefore }) => sharedBefore.getTime());

        expect(revokes).toHaveLength(2);
        expect(switchedOn).toBeGreaterThanOrEqual(switchedOff ?? Number.POSITIVE_INFINITY);
        expect(events).toHaveLength(2);
        expect(events[1]).toMatchObject({
          enabled: true,
          revoked_link_count: 0,
          revoked_recap_count: 0,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses members who are not admins or owners and revokes nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { callId } = yield* seedSharedWork;

        const result = yield* runMutator(orgServerMutators.setPublicLinksEnabled, {
          args: { enabled: false },
          ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
        }).pipe(Effect.exit);

        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new NotAllowedException({
                message: "Only workspace admins and owners can change public link settings.",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* db.publicLink.count({ where: { organizationId: REINTERSECT_ORG_ID } })).toBe(
          2,
        );
        expect(call.recapShareToken).not.toBeNull();
        expect(yield* publicLinkEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
