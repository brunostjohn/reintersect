import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit } from "effect";
import { vi } from "vitest";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { orgServerMutators } from "#mutations/server/org";
import { seedCall } from "#routes/calls/callTestFixtures";

vi.mock("#billing/subscriptions", () => ({
  invalidateBetterAuthOrganizationCache: () => Effect.void,
}));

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
