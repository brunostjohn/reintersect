import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { memberServerMutators } from "#mutations/server/member";
import { seedCall } from "#routes/calls/callTestFixtures";

const PAST_DISMISSED_AT = 1_753_996_800_000;
const ONE_DAY_MS = 86_400_000;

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

  it.effect(
    "refreshes the shared recaps the renamed user took part in, not for a subtitle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const sharedCallId = createId();
        const otherCallId = createId();
        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

        yield* Effect.forEach([sharedCallId, otherCallId], (callId) =>
          seedCall({ callId, status: "ended" }),
        );
        yield* db.call.update({
          where: { id: sharedCallId },
          data: { recapShareToken: createId() },
        });
        yield* db.callParticipant.createMany({
          data: [
            {
              callId: sharedCallId,
              kind: "member",
              identity: `member:${BRUNO_MEMBER_ID}`,
              memberId: BRUNO_MEMBER_ID,
            },
            {
              callId: otherCallId,
              kind: "member",
              identity: `member:${FABIA_MEMBER_ID}`,
              memberId: FABIA_MEMBER_ID,
            },
          ],
        });

        const revalidations = Effect.map(backgroundJobs.getScheduledJobs, (scheduled) =>
          scheduled.filter(({ jobId }) => jobId === "revalidate-public-recaps"),
        );

        yield* runMutator(memberServerMutators.updateProfile, {
          args: { subtitle: "Founder" },
          ctx,
        });

        const afterSubtitle = yield* revalidations;

        yield* runMutator(memberServerMutators.updateProfile, {
          args: { firstName: "Ada" },
          ctx,
        });

        expect(afterSubtitle).toEqual([]);
        expect(yield* revalidations).toEqual([
          expect.objectContaining({ payload: { callIds: [sharedCallId] } }),
        ]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] member.dismissSetupChecklist", () => {
  it.effect(
    "records the dismissal on the calling member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(memberServerMutators.dismissSetupChecklist, {
          args: { dismissedAt: PAST_DISMISSED_AT },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(
          yield* db.member.findUnique({
            where: { id: BRUNO_MEMBER_ID },
            select: { setupChecklistDismissedAt: true },
          }),
        ).toEqual({ setupChecklistDismissedAt: new Date(PAST_DISMISSED_AT) });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "clamps a future dismissal to the server clock",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const beforeMutation = Date.now();

        yield* runMutator(memberServerMutators.dismissSetupChecklist, {
          args: { dismissedAt: beforeMutation + ONE_DAY_MS },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const member = yield* db.member.findUnique({
          where: { id: BRUNO_MEMBER_ID },
          select: { setupChecklistDismissedAt: true },
        });

        expect(member?.setupChecklistDismissedAt?.getTime()).toBeGreaterThanOrEqual(beforeMutation);
        expect(member?.setupChecklistDismissedAt?.getTime()).toBeLessThanOrEqual(Date.now());
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] member.setAgentInitiationsEnabled", () => {
  it.effect(
    "turns the caller's initiations off and captures the change once the write commits",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* runMutator(memberServerMutators.setAgentInitiationsEnabled, {
          args: { enabled: false },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(
          yield* db.member.findUnique({
            where: { id: BRUNO_MEMBER_ID },
            select: { agentInitiationsEnabled: true },
          }),
        ).toEqual({ agentInitiationsEnabled: false });

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual(["agent_initiations_toggled"]);
        expect(captures[0]?.properties).toMatchObject({ enabled: false });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves another member's row alone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const result = yield* runMutator(memberServerMutators.setAgentInitiationsEnabled, {
          args: { enabled: false },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(
          yield* db.member.findUnique({
            where: { id: FABIA_MEMBER_ID },
            select: { agentInitiationsEnabled: true },
          }),
        ).toEqual({ agentInitiationsEnabled: true });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
