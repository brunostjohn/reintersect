import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { vi } from "vitest";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { orgServerMutators } from "#mutations/server/org";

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
