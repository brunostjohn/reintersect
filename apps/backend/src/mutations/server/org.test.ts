import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CreateTeamDeleteKey } from "@reintersect/background-jobs";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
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
    "schedules all notification cleanup for the removed workspace member",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;
        const db = yield* PrismaService;

        const soleOwnerTeamId = createId();

        yield* db.team.create({
          data: {
            id: soleOwnerTeamId,
            name: "Removed owner's circle",
            emoji: "🗑️",
            slug: `removed-owner-${soleOwnerTeamId}`,
            orgId: REINTERSECT_ORG_ID,
            teamMembers: {
              create: { id: createId(), memberId: FABIA_MEMBER_ID, role: "owner" },
            },
          },
        });

        yield* runMutator(orgServerMutators.removeMember, {
          args: { memberId: FABIA_MEMBER_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "remove-workspace-member-notifications",
            idempotencyKey: undefined,
            payload: { memberId: FABIA_MEMBER_ID, revokedAt: expect.any(Number) },
          }),
        );
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "remove-notifications",
            idempotencyKey: soleOwnerTeamId,
            payload: { deleteKey: CreateTeamDeleteKey(soleOwnerTeamId) },
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
