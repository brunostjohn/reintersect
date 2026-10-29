import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CreateTeamDeleteKey } from "@reintersect/background-jobs";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { updateTeamHead } from "@reintersect/database/turnState";
import { deterministicUlid } from "@reintersect/database/ulid";
import { NotificationKeys } from "@reintersect/effect/schema";
import { observeRedisPublications } from "@reintersect/effect/test/redis";
import { Effect, Exit } from "effect";
import {
  createServerTestLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { STORY_ACCESS_CHANNEL } from "#collab/auth/publish";
import { seedHostCircle, seedHostConnection, seedSlackPeer } from "#connect/testFixtures";
import { teamMemberServerMutators } from "#mutations/server/teamMember";

describe("[zero.server] teamMember.add", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberServerMutators.add, {
          args: {
            createdAt: Date.now(),
            id: "not-a-valid-cuid",
            teamSlug: "bruno-only",
            memberId: FABIA_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expectParseError(mutatorResult, "Invalid cuid2 ID");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] teamMember.markAllActivityRead", () => {
  it.effect(
    "marks circle activity and notifications read and schedules push dismissal",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const activityId = deterministicUlid(Date.UTC(2030, 0, 1), "circle-head");
        const notificationId = "server-circle-read-notification";
        const postIds = [createId(), createId()];
        const teamMember = yield* db.teamMember.findUniqueOrThrow({
          where: {
            teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          },
          select: { id: true },
        });

        yield* updateTeamHead({
          teamId: ALL_HANDS_TEAM_ID,
          data: { latestActivityId: activityId },
        });
        yield* db.teamMessageBoardPost.createMany({
          data: postIds.map((id) => ({
            id,
            title: {},
            content: {},
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
          })),
        });
        yield* db.teamMessageBoardPostSubscriber.createMany({
          data: postIds.map((postId) => ({
            id: createId(),
            postId,
            teamMemberId: teamMember.id,
            notificationPreference: "default" as const,
            hasUnreadActivity: true,
          })),
        });
        yield* db.notification.create({
          data: {
            activeEpisodeGroupId: ALL_HANDS_TEAM_ID,
            body: "Unread circle activity",
            data: {},
            deleteKeys: [NotificationKeys.team(ALL_HANDS_TEAM_ID)],
            id: notificationId,
            memberId: BRUNO_MEMBER_ID,
            notificationType: "test",
          },
        });

        yield* runMutator(teamMemberServerMutators.markAllActivityRead, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(
          yield* db.teamMessageBoardPostSubscriber.findMany({
            where: { postId: { in: postIds } },
            orderBy: { postId: "asc" },
            select: { hasUnreadActivity: true, lastSeenActivityId: true },
          }),
        ).toEqual([
          { hasUnreadActivity: false, lastSeenActivityId: activityId },
          { hasUnreadActivity: false, lastSeenActivityId: activityId },
        ]);
        expect(
          yield* db.notification.findUniqueOrThrow({
            where: { id: notificationId },
            select: { activeEpisodeGroupId: true, isRead: true },
          }),
        ).toEqual({ activeEpisodeGroupId: null, isRead: true });

        const backgroundJobs = yield* BackgroundJobsTest;
        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "queue-push-notification-dismissals",
            payload: expect.objectContaining({
              ids: expect.arrayContaining([notificationId]),
              userId: BRUNO_USER_ID,
            }),
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] teamMember.batchAdd", () => {
  it.effect(
    "should batch add members via server mutator",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberServerMutators.batchAdd, {
          args: {
            createdAt: Date.now(),
            slug: "bruno-only",
            members: [{ id: createId(), memberId: FABIA_MEMBER_ID, role: "member" }],
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] teamMember.add — activation milestone", () => {
  it.effect(
    "should schedule joinedCircle activation for the added member",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        yield* runMutator(teamMemberServerMutators.add, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamSlug: "bruno-only",
            memberId: FABIA_MEMBER_ID,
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
          userId: FABIA_USER_ID,
          milestone: "joinedCircle",
        });
        expect(activationJobs[0]?.idempotencyKey).toBe(`activation-joinedCircle-${FABIA_USER_ID}`);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] teamMember.batchAdd — activation milestone", () => {
  it.effect(
    "should schedule joinedCircle activation for each added member",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        yield* runMutator(teamMemberServerMutators.batchAdd, {
          args: {
            createdAt: Date.now(),
            slug: "bruno-only",
            members: [{ id: createId(), memberId: FABIA_MEMBER_ID, role: "member" }],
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
          userId: FABIA_USER_ID,
          milestone: "joinedCircle",
        });
        expect(activationJobs[0]?.idempotencyKey).toBe(`activation-joinedCircle-${FABIA_USER_ID}`);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] teamMember.leave", () => {
  it.effect(
    "should run circle deletion side effects for the sole owner",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const result = yield* runMutator(teamMemberServerMutators.leave, {
          args: { teamId: BRUNO_TEAM_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        const team = yield* db.team.findUnique({ where: { id: BRUNO_TEAM_ID } });
        const membership = yield* db.teamMember.findUnique({
          where: { teamId_memberId: { teamId: BRUNO_TEAM_ID, memberId: BRUNO_MEMBER_ID } },
        });
        const jobs = yield* backgroundJobs.getScheduledJobs;

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(team).toBeNull();
        expect(membership).toBeNull();
        expect(jobs).toContainEqual(
          expect.objectContaining({
            jobId: "sync-circle-to-meilisearch",
            payload: { teamId: BRUNO_TEAM_ID },
          }),
        );
        expect(jobs).toContainEqual(
          expect.objectContaining({
            jobId: "remove-notifications",
            payload: { deleteKey: CreateTeamDeleteKey(BRUNO_TEAM_ID) },
          }),
        );
        expect(jobs.filter(({ jobId }) => jobId === "connect-gone-sweep")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "sweeps the connect peers when the sole owner leaves a connected circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const backgroundJobs = yield* BackgroundJobsTest;

        const teamId = yield* seedHostCircle([{ memberId: BRUNO_MEMBER_ID, role: "owner" }]);
        const connectionId = yield* seedHostConnection(teamId);

        yield* seedSlackPeer({ connectionId });

        const result = yield* runMutator(teamMemberServerMutators.leave, {
          args: { teamId },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        const team = yield* db.team.findUnique({ where: { id: teamId } });
        const jobs = yield* backgroundJobs.getScheduledJobs;

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(team).toBeNull();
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
});

describe("[zero.server] teamMember notification cleanup", () => {
  it.effect(
    "schedules member-scoped cleanup when an admin removes a circle member",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;

        yield* runMutator(teamMemberServerMutators.remove, {
          args: { teamSlug: "all-hands", memberId: FABIA_MEMBER_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "remove-circle-member-notifications",
            idempotencyKey: undefined,
            payload: {
              revocations: [{ teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID }],
              revokedAt: expect.any(Number),
            },
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules member-scoped cleanup when a member leaves a surviving circle",
    Effect.fn(
      function* () {
        const backgroundJobs = yield* BackgroundJobsTest;

        yield* runMutator(teamMemberServerMutators.leave, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        });

        expect(yield* backgroundJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "remove-circle-member-notifications",
            idempotencyKey: undefined,
            payload: {
              revocations: [{ teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID }],
              revokedAt: expect.any(Number),
            },
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] teamMember story access", () => {
  it.effect(
    "publishes a story access change for the removed member once the removal commits",
    Effect.fn(
      function* () {
        const { publications } = yield* observeRedisPublications({
          operation: runMutator(teamMemberServerMutators.remove, {
            args: { teamSlug: "all-hands", memberId: FABIA_MEMBER_ID },
            ctx: {
              memberId: BRUNO_MEMBER_ID,
              orgId: REINTERSECT_ORG_ID,
              userId: BRUNO_USER_ID,
            },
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

// describe("[zero.server] teamMember.remove", () => {
//   it.effect(
//     "should fail with invalid CUID for memberId",
//     Effect.fn(
//       function* () {
//         const mutatorResult = yield* runMutator(teamMemberServerMutators.remove, {
//           args: {
//             teamSlug: "bruno-only",
//             memberId: "not-a-valid-cuid",
//           },
//           ctx: {
//             memberId: BRUNO_MEMBER_ID,
//             orgId: REINTERSECT_ORG_ID,
//             userId: BRUNO_USER_ID,
//           },
//         }).pipe(Effect.exit);

//         expect(mutatorResult).toStrictEqual(Exit.fail(new IdError({ message: "Invalid ID" })));
//       },
//       Effect.provide(createServerTestLayer({ seed: true })),
//       Effect.withConfigProvider(MockConfigProvider),
//     ),
//   );
// });

// describe("[zero.server] teamMember.updateRole", () => {
//   it.effect(
//     "should fail with invalid CUID for memberId",
//     Effect.fn(
//       function* () {
//         const mutatorResult = yield* runMutator(teamMemberServerMutators.updateRole, {
//           args: {
//             teamSlug: "bruno-only",
//             memberId: "not-a-valid-cuid",
//             role: "admin",
//           },
//           ctx: {
//             memberId: BRUNO_MEMBER_ID,
//             orgId: REINTERSECT_ORG_ID,
//             userId: BRUNO_USER_ID,
//           },
//         }).pipe(Effect.exit);

//         expect(mutatorResult).toStrictEqual(Exit.fail(new IdError({ message: "Invalid ID" })));
//       },
//       Effect.withConfigProvider(MockConfigProvider),
//       Effect.provide(createServerTestLayer({ seed: true })),
//     ),
//   );
// });
