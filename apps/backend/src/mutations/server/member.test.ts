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
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { SETUP_ITEM_SLUGS } from "@reintersect/zero/mutations";
import { Effect, Equal, Exit } from "effect";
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

describe("[zero.server] member.completeSetupChecklist", () => {
  it.effect(
    "rejects an uncommitted skip and captures completion only after every claimed skip is saved",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { setupSkippedItems: SETUP_ITEM_SLUGS.filter((slug) => slug !== "connectors") },
        });
        const rejected = yield* runMutator(memberServerMutators.completeSetupChecklist, {
          args: { completedAt: PAST_DISMISSED_AT, skippedItems: SETUP_ITEM_SLUGS },
          ctx,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            rejected,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "skippedItems",
                message: "Setup checklist skips must be saved before completion",
              }),
            ),
          ),
        ).toBe(true);
        expect(
          yield* db.member.count({ where: { setupChecklistCompletedAt: { not: null } } }),
        ).toBe(0);
        expect(yield* posthog.getCapturedEvents).toEqual([]);

        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { setupSkippedItems: [...SETUP_ITEM_SLUGS] },
        });
        yield* runMutator(memberServerMutators.completeSetupChecklist, {
          args: { completedAt: PAST_DISMISSED_AT, skippedItems: SETUP_ITEM_SLUGS },
          ctx,
        });

        expect(
          yield* db.member.findUnique({
            where: { id: BRUNO_MEMBER_ID },
            select: { setupChecklistCompletedAt: true },
          }),
        ).toEqual({ setupChecklistCompletedAt: new Date(PAST_DISMISSED_AT) });
        expect((yield* posthog.getCapturedEvents).map(({ event }) => event)).toEqual([
          "setup_checklist_completed",
        ]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "clamps a future completion to the server clock and preserves it when analytics fails",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { setupSkippedItems: [...SETUP_ITEM_SLUGS] },
        });
        yield* posthog.failCaptures;

        const beforeMutation = Date.now();

        yield* runMutator(memberServerMutators.completeSetupChecklist, {
          args: { completedAt: beforeMutation + ONE_DAY_MS, skippedItems: SETUP_ITEM_SLUGS },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const member = yield* db.member.findUnique({
          where: { id: BRUNO_MEMBER_ID },
          select: { setupChecklistCompletedAt: true },
        });

        expect(member?.setupChecklistCompletedAt?.getTime()).toBeGreaterThanOrEqual(beforeMutation);
        expect(member?.setupChecklistCompletedAt?.getTime()).toBeLessThanOrEqual(Date.now());
        expect((yield* posthog.getCaptureAttempts).map(({ event }) => event)).toEqual([
          "setup_checklist_completed",
        ]);
        expect(yield* posthog.getCapturedEvents).toEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "records completion and captures it once after commit",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { setupSkippedItems: [...SETUP_ITEM_SLUGS] },
        });
        yield* runMutator(memberServerMutators.completeSetupChecklist, {
          args: { completedAt: PAST_DISMISSED_AT, skippedItems: SETUP_ITEM_SLUGS },
          ctx,
        });
        yield* runMutator(memberServerMutators.completeSetupChecklist, {
          args: { completedAt: PAST_DISMISSED_AT + 1, skippedItems: SETUP_ITEM_SLUGS },
          ctx,
        });

        expect(
          yield* db.member.findUnique({
            where: { id: BRUNO_MEMBER_ID },
            select: { setupChecklistCompletedAt: true, setupChecklistDismissedAt: true },
          }),
        ).toEqual({
          setupChecklistCompletedAt: new Date(PAST_DISMISSED_AT),
          setupChecklistDismissedAt: null,
        });
        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual(["setup_checklist_completed"]);
        expect(captures[0]?.properties).toMatchObject({
          flow: "owner",
          skipped_items: SETUP_ITEM_SLUGS.length,
          member_id: BRUNO_MEMBER_ID,
          workspace_id: REINTERSECT_ORG_ID,
          $insert_id: `setup_checklist_completed:${BRUNO_MEMBER_ID}`,
        });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "does not capture completion after an unauthorized attempt or manual dismissal",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
        const denied = yield* runMutator(memberServerMutators.completeSetupChecklist, {
          args: { completedAt: PAST_DISMISSED_AT, skippedItems: SETUP_ITEM_SLUGS },
          ctx: { ...ctx, memberId: FABIA_MEMBER_ID },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(denied)).toBe(true);

        yield* runMutator(memberServerMutators.dismissSetupChecklist, {
          args: { dismissedAt: PAST_DISMISSED_AT },
          ctx,
        });
        yield* runMutator(memberServerMutators.completeSetupChecklist, {
          args: { completedAt: PAST_DISMISSED_AT, skippedItems: SETUP_ITEM_SLUGS },
          ctx,
        });

        expect(
          yield* db.member.count({ where: { setupChecklistCompletedAt: { not: null } } }),
        ).toBe(0);
        expect(yield* posthog.getCapturedEvents).toEqual([]);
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
