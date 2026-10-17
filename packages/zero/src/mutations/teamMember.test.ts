import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { initialChatReadEntryId } from "@reintersect/database/circleChat";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  teamMemberReadState,
  teamMemberReadStateSelect,
  updateTeamHead,
  updateTeamMemberReadStateMany,
} from "@reintersect/database/turnState";
import { deterministicUlid } from "@reintersect/database/ulid";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Duration, Effect, Equal, Exit, Option, Schema } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import {
  AlreadyExistsException,
  EveryoneCircleException,
  InvalidArgumentException,
  NoActionsOnYourselfException,
  NotAllowedException,
} from "#effect/errors";
import { teamMemberClientMutators } from "#mutations/index";

const CtidRowsSchema = Schema.Tuple(Schema.Struct({ ctid: Schema.String }));

const readStateCtid = Effect.fn("test.readStateCtid")(function* (id: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM "TeamMemberReadState" WHERE "id" = ${id}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
});

interface ReadStateFields {
  readonly lastSeenActivityId?: string | null;
  readonly chatReadEntryId?: string | null;
}

interface SetReadStateOptions {
  readonly teamId: string;
  readonly memberId: string;
  readonly data: ReadStateFields;
}

const setReadState = Effect.fn("test.setReadState")(function* ({
  teamId,
  memberId,
  data,
}: SetReadStateOptions) {
  const db = yield* PrismaService;

  const { id } = yield* db.teamMember.findUniqueOrThrow({
    where: { teamId_memberId: { teamId, memberId } },
    select: { id: true },
  });

  yield* updateTeamMemberReadStateMany({ teamMemberIds: [id], data });

  return id;
});

const readStateOf = Effect.fn("test.readStateOf")(function* (teamMemberId: string) {
  const db = yield* PrismaService;

  return teamMemberReadState(
    yield* db.teamMember.findUniqueOrThrow({
      where: { id: teamMemberId },
      select: teamMemberReadStateSelect,
    }),
  );
});

describe("[zero.client] teamMember.markActivitySeen", () => {
  it.effect(
    "advances monotonically and never beyond observed circle activity",
    Effect.fn(
      function* () {
        const olderActivityId = deterministicUlid(Date.UTC(2030, 0, 1), "older");
        const currentActivityId = deterministicUlid(Date.UTC(2030, 0, 2), "current");
        const latestActivityId = deterministicUlid(Date.UTC(2030, 0, 3), "latest");
        const futureActivityId = deterministicUlid(Date.UTC(2030, 0, 4), "future");

        yield* updateTeamHead({
          teamId: ALL_HANDS_TEAM_ID,
          data: { latestActivityId },
        });
        const teamMemberId = yield* setReadState({
          teamId: ALL_HANDS_TEAM_ID,
          memberId: BRUNO_MEMBER_ID,
          data: { lastSeenActivityId: currentActivityId },
        });

        const ctx = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };
        yield* runMutator(teamMemberClientMutators.markActivitySeen, {
          args: { teamId: ALL_HANDS_TEAM_ID, throughActivityId: olderActivityId },
          ctx,
        });
        yield* runMutator(teamMemberClientMutators.markActivitySeen, {
          args: { teamId: ALL_HANDS_TEAM_ID, throughActivityId: futureActivityId },
          ctx,
        });

        expect((yield* readStateOf(teamMemberId)).lastSeenActivityId).toBe(latestActivityId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes nothing when the member has already seen that activity",
    Effect.fn(
      function* () {
        const olderActivityId = deterministicUlid(Date.UTC(2030, 0, 1), "older");
        const latestActivityId = deterministicUlid(Date.UTC(2030, 0, 2), "latest");

        yield* updateTeamHead({
          teamId: ALL_HANDS_TEAM_ID,
          data: { latestActivityId },
        });

        const teamMemberId = yield* setReadState({
          teamId: ALL_HANDS_TEAM_ID,
          memberId: BRUNO_MEMBER_ID,
          data: { lastSeenActivityId: latestActivityId },
        });
        const before = yield* readStateCtid(teamMemberId);

        yield* runMutator(teamMemberClientMutators.markActivitySeen, {
          args: { teamId: ALL_HANDS_TEAM_ID, throughActivityId: olderActivityId },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(teamMemberClientMutators.markActivitySeen, {
          args: { teamId: ALL_HANDS_TEAM_ID, throughActivityId: latestActivityId },
          ctx: BRUNO_CTX,
        });

        expect(yield* readStateCtid(teamMemberId)).toBe(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects an inactive circle member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const activityId = deterministicUlid(Date.UTC(2030, 0, 1), "activity");

        yield* db.teamMember.update({
          where: {
            teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          },
          data: { disabled: true },
        });

        const result = yield* runMutator(teamMemberClientMutators.markActivitySeen, {
          args: { teamId: ALL_HANDS_TEAM_ID, throughActivityId: activityId },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] teamMember.markAllActivityRead", () => {
  it.effect(
    "clears unread posts without advancing the circle watermark when the circle has no activity",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = createId();
        const notificationId = "circle-read-notification";
        const subscriberId = createId();
        const membership = yield* db.teamMember.findUniqueOrThrow({
          where: {
            teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          },
          select: { id: true },
        });

        yield* updateTeamHead({
          teamId: ALL_HANDS_TEAM_ID,
          data: { latestActivityId: null },
        });
        yield* updateTeamMemberReadStateMany({
          teamMemberIds: [membership.id],
          data: { lastSeenActivityId: null },
        });
        yield* db.teamMessageBoardPost.create({
          data: {
            id: postId,
            title: {},
            content: {},
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
          },
        });
        yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            id: subscriberId,
            postId,
            teamMemberId: membership.id,
            notificationPreference: "default",
            hasUnreadActivity: true,
          },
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

        yield* runMutator(teamMemberClientMutators.markAllActivityRead, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect((yield* readStateOf(membership.id)).lastSeenActivityId).toBeNull();
        expect(
          yield* db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
            where: { id: subscriberId },
            select: { hasUnreadActivity: true, lastSeenActivityId: true },
          }),
        ).toEqual({ hasUnreadActivity: false, lastSeenActivityId: null });
        expect(
          yield* db.notification.findUniqueOrThrow({
            where: { id: notificationId },
            select: { activeEpisodeGroupId: true, isRead: true, readAt: true },
          }),
        ).toEqual({ activeEpisodeGroupId: null, isRead: true, readAt: expect.any(Date) });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "advances the circle and post watermarks through all observed activity",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = createId();
        const subscriberId = createId();
        const olderActivityId = deterministicUlid(Date.UTC(2030, 0, 1), "older");
        const currentActivityId = deterministicUlid(Date.UTC(2030, 0, 2), "current");
        const teamMember = yield* db.teamMember.findUniqueOrThrow({
          where: {
            teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          },
          select: { id: true },
        });

        yield* updateTeamHead({
          teamId: ALL_HANDS_TEAM_ID,
          data: { latestActivityId: currentActivityId },
        });
        yield* updateTeamMemberReadStateMany({
          teamMemberIds: [teamMember.id],
          data: { lastSeenActivityId: olderActivityId },
        });
        yield* db.teamMessageBoardPost.create({
          data: {
            id: postId,
            title: {},
            content: {},
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
          },
        });
        yield* db.teamMessageBoardEvent.create({
          data: {
            id: currentActivityId,
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            sortPath: currentActivityId,
            activitySortPath: currentActivityId,
          },
        });
        yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            id: subscriberId,
            postId,
            teamMemberId: teamMember.id,
            notificationPreference: "default",
            hasUnreadActivity: true,
            lastSeenActivityId: olderActivityId,
          },
        });

        const ctx = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };
        yield* runMutator(teamMemberClientMutators.markAllActivityRead, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx,
        });

        expect((yield* readStateOf(teamMember.id)).lastSeenActivityId).toBe(currentActivityId);
        expect(
          yield* db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
            where: { id: subscriberId },
            select: { hasUnreadActivity: true, lastSeenActivityId: true },
          }),
        ).toEqual({ hasUnreadActivity: false, lastSeenActivityId: currentActivityId });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "marks every unread post through the current circle activity head",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const observedActivityId = deterministicUlid(Date.UTC(2030, 0, 2), "observed");
        const newerActivityId = deterministicUlid(Date.UTC(2030, 0, 3), "newer");
        const teamMember = yield* db.teamMember.findUniqueOrThrow({
          where: {
            teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          },
          select: { id: true },
        });
        const observedPost = yield* db.teamMessageBoardPost.create({
          data: {
            id: createId(),
            title: {},
            content: {},
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
          },
        });
        const newerPost = yield* db.teamMessageBoardPost.create({
          data: {
            id: createId(),
            title: {},
            content: {},
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
          },
        });
        const observedSubscriberId = createId();
        const newerSubscriberId = createId();

        yield* updateTeamHead({
          teamId: ALL_HANDS_TEAM_ID,
          data: { latestActivityId: newerActivityId },
        });
        yield* db.teamMessageBoardEvent.createMany({
          data: [
            {
              id: observedActivityId,
              teamId: ALL_HANDS_TEAM_ID,
              postId: observedPost.id,
              sortPath: observedActivityId,
              activitySortPath: observedActivityId,
            },
            {
              id: newerActivityId,
              teamId: ALL_HANDS_TEAM_ID,
              postId: newerPost.id,
              sortPath: newerActivityId,
              activitySortPath: newerActivityId,
            },
          ],
        });
        yield* db.teamMessageBoardPostSubscriber.createMany({
          data: [
            {
              id: observedSubscriberId,
              postId: observedPost.id,
              teamMemberId: teamMember.id,
              notificationPreference: "default",
              hasUnreadActivity: true,
            },
            {
              id: newerSubscriberId,
              postId: newerPost.id,
              teamMemberId: teamMember.id,
              notificationPreference: "default",
              hasUnreadActivity: true,
            },
          ],
        });

        yield* runMutator(teamMemberClientMutators.markAllActivityRead, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect((yield* readStateOf(teamMember.id)).lastSeenActivityId).toBe(newerActivityId);
        expect(
          yield* db.teamMessageBoardPostSubscriber.findMany({
            where: { id: { in: [observedSubscriberId, newerSubscriberId] } },
            orderBy: { id: "asc" },
            select: { id: true, hasUnreadActivity: true, lastSeenActivityId: true },
          }),
        ).toEqual(
          [
            {
              id: observedSubscriberId,
              hasUnreadActivity: false,
              lastSeenActivityId: newerActivityId,
            },
            {
              id: newerSubscriberId,
              hasUnreadActivity: false,
              lastSeenActivityId: newerActivityId,
            },
          ].sort((left, right) => left.id.localeCompare(right.id)),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] teamMember.add", () => {
  it.effect(
    "should add a member to a team when user is admin",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamMemberId = createId();

        // Bruno is owner of bruno-only team, add Fabia
        const mutatorResult = yield* runMutator(teamMemberClientMutators.add, {
          args: {
            createdAt: Date.now(),
            id: teamMemberId,
            teamSlug: "bruno-only",
            memberId: FABIA_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const addedMember = yield* db.teamMember
          .findFirst({
            where: { id: teamMemberId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(addedMember.memberId).toBe(FABIA_MEMBER_ID);
        expect(addedMember.role).toBe("member");
        expect(addedMember.disabled).toBe(false);
        expect(addedMember.notificationMode).toBe("all");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail if member already exists in team",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberClientMutators.add, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamSlug: "all-hands",
            memberId: FABIA_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "Member already in team",
              entityName: "teamMember",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail if user is not admin or owner",
    Effect.fn(
      function* () {
        // Fabia is a seeded member, but not in the bruno-only team.
        const mutatorResult = yield* runMutator(teamMemberClientMutators.add, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamSlug: "bruno-only",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject an admin membership from a mismatched session",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberClientMutators.add, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamSlug: "bruno-only",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to add a member to a public team",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Make frens team public
        yield* db.team.update({
          where: { id: FRENS_TEAM_ID },
          data: { visibility: "public" },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.add, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamSlug: "frens",
            memberId: FABIA_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Cannot add a member to a public team" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should re-enable a previously disabled team member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // First, disable Austin in all-hands team
        yield* db.teamMember.updateMany({
          where: {
            memberId: AUSTIN_MEMBER_ID,
            team: { slug: "all-hands" },
          },
          data: {
            disabled: true,
            notificationMode: "relevant",
            notificationsMutedAt: new Date("2030-01-01T00:00:00.000Z"),
            notificationsMutedUntil: null,
          },
        });

        // Verify Austin is disabled
        const disabledMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(disabledMember.disabled).toBe(true);

        // Now try to add Austin again - should re-enable
        const mutatorResult = yield* runMutator(teamMemberClientMutators.add, {
          args: {
            createdAt: Date.now(),
            id: createId(), // This ID won't be used since we're updating
            teamSlug: "all-hands",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        // Verify Austin is now enabled
        const reenabledMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(reenabledMember.disabled).toBe(false);
        expect(reenabledMember.notificationMode).toBe("relevant");
        expect(reenabledMember.notificationsMutedAt).toEqual(new Date("2030-01-01T00:00:00.000Z"));
        expect(reenabledMember.notificationsMutedUntil).toBeNull();
        // Should keep the same team member record
        expect(reenabledMember.id).toBe(disabledMember.id);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject a member from another workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const organization = yield* db.organization.create({ data: { name: "Other workspace" } });
        const member = yield* db.member.create({
          data: {
            organizationId: organization.id,
            userId: FABIA_USER_ID,
            role: "member",
          },
        });
        yield* db.actor.create({ data: { id: member.id, kind: "member", memberId: member.id } });
        const teamMemberId = createId();

        const mutatorResult = yield* runMutator(teamMemberClientMutators.add, {
          args: {
            createdAt: Date.now(),
            id: teamMemberId,
            teamSlug: "bruno-only",
            memberId: member.id,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Cannot add this member to the team" })),
        );
        expect(yield* db.teamMember.findUnique({ where: { id: teamMemberId } })).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject a deactivated workspace member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamMemberId = createId();

        yield* db.member.update({
          where: { id: FABIA_MEMBER_ID },
          data: { deactivated: true },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.add, {
          args: {
            createdAt: Date.now(),
            id: teamMemberId,
            teamSlug: "bruno-only",
            memberId: FABIA_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Cannot add this member to the team" })),
        );
        expect(yield* db.teamMember.findUnique({ where: { id: teamMemberId } })).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] teamMember.batchAdd", () => {
  it.effect(
    "should add multiple members to a team",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Bruno is owner of bruno-only, batch add Fabia and Austin
        const mutatorResult = yield* runMutator(teamMemberClientMutators.batchAdd, {
          args: {
            createdAt: Date.now(),
            slug: "bruno-only",
            members: [
              { id: createId(), memberId: FABIA_MEMBER_ID, role: "member" },
              { id: createId(), memberId: AUSTIN_MEMBER_ID, role: "admin" },
            ],
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const fabiaMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: FABIA_MEMBER_ID,
              team: { slug: "bruno-only" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(fabiaMember.role).toBe("member");
        expect(fabiaMember.disabled).toBe(false);
        expect(fabiaMember.notificationMode).toBe("all");

        const austinMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { slug: "bruno-only" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(austinMember.role).toBe("admin");
        expect(austinMember.disabled).toBe(false);
        expect(austinMember.notificationMode).toBe("all");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should skip members that already exist and are active",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Fabia is already in all-hands, Austin is also in it
        const mutatorResult = yield* runMutator(teamMemberClientMutators.batchAdd, {
          args: {
            createdAt: Date.now(),
            slug: "all-hands",
            members: [{ id: createId(), memberId: FABIA_MEMBER_ID, role: "admin" }],
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        // Should succeed (skips existing), not fail like the single add does
        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        // Fabia's role should NOT have changed since she wasn't disabled
        const fabiaMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: FABIA_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(fabiaMember.role).toBe("member");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should re-enable disabled members with the requested role",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Disable Austin in all-hands
        yield* db.teamMember.updateMany({
          where: {
            memberId: AUSTIN_MEMBER_ID,
            team: { slug: "all-hands" },
          },
          data: {
            disabled: true,
            role: "member",
            notificationMode: "relevant",
            notificationsMutedAt: new Date("2030-01-01T00:00:00.000Z"),
            notificationsMutedUntil: new Date("2030-01-08T00:00:00.000Z"),
          },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.batchAdd, {
          args: {
            createdAt: Date.now(),
            slug: "all-hands",
            members: [{ id: createId(), memberId: AUSTIN_MEMBER_ID, role: "admin" }],
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const austinMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(austinMember.disabled).toBe(false);
        expect(austinMember.role).toBe("admin");
        expect(austinMember.notificationMode).toBe("relevant");
        expect(austinMember.notificationsMutedAt).toEqual(new Date("2030-01-01T00:00:00.000Z"));
        expect(austinMember.notificationsMutedUntil).toEqual(new Date("2030-01-08T00:00:00.000Z"));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail if user is not admin or owner",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberClientMutators.batchAdd, {
          args: {
            createdAt: Date.now(),
            slug: "bruno-only",
            members: [{ id: createId(), memberId: AUSTIN_MEMBER_ID, role: "member" }],
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to batch add to a public team",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({
          where: { id: FRENS_TEAM_ID },
          data: { visibility: "public" },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.batchAdd, {
          args: {
            createdAt: Date.now(),
            slug: "frens",
            members: [{ id: createId(), memberId: FABIA_MEMBER_ID, role: "member" }],
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Cannot add members to a public team" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject a cross-workspace member without partially applying the batch",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const organization = yield* db.organization.create({ data: { name: "Other workspace" } });
        const foreignMember = yield* db.member.create({
          data: {
            organizationId: organization.id,
            userId: FABIA_USER_ID,
            role: "member",
          },
        });
        yield* db.actor.create({
          data: { id: foreignMember.id, kind: "member", memberId: foreignMember.id },
        });
        const validTeamMemberId = createId();
        const foreignTeamMemberId = createId();

        const mutatorResult = yield* runMutator(teamMemberClientMutators.batchAdd, {
          args: {
            createdAt: Date.now(),
            slug: "bruno-only",
            members: [
              { id: validTeamMemberId, memberId: FABIA_MEMBER_ID, role: "member" },
              { id: foreignTeamMemberId, memberId: foreignMember.id, role: "member" },
            ],
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Cannot add this member to the team" })),
        );
        expect(
          yield* db.teamMember.findMany({
            where: { id: { in: [validTeamMemberId, foreignTeamMemberId] } },
          }),
        ).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject a deactivated workspace member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamMemberId = createId();

        yield* db.member.update({
          where: { id: FABIA_MEMBER_ID },
          data: { deactivated: true },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.batchAdd, {
          args: {
            createdAt: Date.now(),
            slug: "bruno-only",
            members: [{ id: teamMemberId, memberId: FABIA_MEMBER_ID, role: "member" }],
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Cannot add this member to the team" })),
        );
        expect(yield* db.teamMember.findUnique({ where: { id: teamMemberId } })).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] teamMember.remove", () => {
  it.effect(
    "should disable a team member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.updateMany({
          where: {
            memberId: AUSTIN_MEMBER_ID,
            team: { slug: "all-hands" },
          },
          data: { notificationMode: "all" },
        });

        // Bruno is owner of all-hands, remove Austin
        const mutatorResult = yield* runMutator(teamMemberClientMutators.remove, {
          args: {
            teamSlug: "all-hands",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const removedMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(removedMember.disabled).toBe(true);
        expect(removedMember.notificationMode).toBe("all");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail if user is not admin or owner",
    Effect.fn(
      function* () {
        // Fabia is not in frens team, cannot remove Austin
        const mutatorResult = yield* runMutator(teamMemberClientMutators.remove, {
          args: {
            teamSlug: "frens",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when admin tries to remove themselves",
    Effect.fn(
      function* () {
        // Austin is Admin in frens team, tries to remove himself
        const mutatorResult = yield* runMutator(teamMemberClientMutators.remove, {
          args: {
            teamSlug: "frens",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new NoActionsOnYourselfException({ message: "Cannot remove yourself from team" }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to remove a member from a public team",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({
          where: { id: FRENS_TEAM_ID },
          data: { visibility: "public" },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.remove, {
          args: {
            teamSlug: "frens",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "Cannot remove a member from a public team" }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reset role to Member when removing an admin",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Austin is Admin in all-hands team
        const mutatorResult = yield* runMutator(teamMemberClientMutators.remove, {
          args: {
            teamSlug: "all-hands",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const removedMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(removedMember.disabled).toBe(true);
        expect(removedMember.role).toBe("member");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to remove the team owner",
    Effect.fn(
      function* () {
        // Bruno is Owner of frens team, Austin (Admin) tries to remove him
        const mutatorResult = yield* runMutator(teamMemberClientMutators.remove, {
          args: {
            teamSlug: "frens",
            memberId: BRUNO_MEMBER_ID,
          },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Cannot remove the team owner" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] teamMember.updateRole", () => {
  it.effect(
    "should update member role",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Bruno is owner, update Austin's role to Member (Austin is currently Admin in all-hands)
        const mutatorResult = yield* runMutator(teamMemberClientMutators.updateRole, {
          args: {
            teamSlug: "all-hands",
            memberId: AUSTIN_MEMBER_ID,
            role: "member",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const updatedMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(updatedMember.role).toBe("member");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to change own role",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberClientMutators.updateRole, {
          args: {
            teamSlug: "all-hands",
            memberId: BRUNO_MEMBER_ID,
            role: "member",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NoActionsOnYourselfException({ message: "Cannot change your own role" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should transfer ownership to another member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Bruno (Owner) transfers ownership to Austin (Admin) in all-hands
        const mutatorResult = yield* runMutator(teamMemberClientMutators.updateRole, {
          args: {
            teamSlug: "all-hands",
            memberId: AUSTIN_MEMBER_ID,
            role: "owner",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const newOwner = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(newOwner.role).toBe("owner");

        const demotedOwner = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(demotedOwner.role).toBe("admin");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject transferring ownership to a deactivated workspace member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.member.update({
          where: { id: AUSTIN_MEMBER_ID },
          data: { deactivated: true },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.updateRole, {
          args: {
            teamSlug: "all-hands",
            memberId: AUSTIN_MEMBER_ID,
            role: "owner",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject an admin demoting the owner",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(teamMemberClientMutators.updateRole, {
          args: {
            teamSlug: "all-hands",
            memberId: BRUNO_MEMBER_ID,
            role: "member",
          },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Cannot demote the team owner" })),
        );

        const owner = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(owner.role).toBe("owner");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when non-owner tries to transfer ownership",
    Effect.fn(
      function* () {
        // Austin is Admin in all-hands, tries to make Fabia Owner
        const mutatorResult = yield* runMutator(teamMemberClientMutators.updateRole, {
          args: {
            teamSlug: "all-hands",
            memberId: FABIA_MEMBER_ID,
            role: "owner",
          },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        // Fails because Austin is not the Owner
        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] teamMember.setNotificationMode", () => {
  it.effect(
    "should set all activity",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(teamMemberClientMutators.setNotificationMode, {
          args: {
            teamSlug: "all-hands",
            notificationMode: "all",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const teamMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(teamMember.notificationMode).toBe("all");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should set relevant activity",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(teamMemberClientMutators.setNotificationMode, {
          args: {
            teamSlug: "all-hands",
            notificationMode: "relevant",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const teamMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(teamMember.notificationMode).toBe("relevant");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail if user is not a member of the team",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberClientMutators.setNotificationMode, {
          args: {
            teamSlug: "frens",
            notificationMode: "all",
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] teamMember notification mute", () => {
  const ctx = {
    memberId: BRUNO_MEMBER_ID,
    orgId: REINTERSECT_ORG_ID,
    userId: BRUNO_USER_ID,
  };

  it.effect(
    "should derive timed and indefinite mute state from closed presets",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* Effect.forEach(
          [
            { preset: "one_hour" as const, duration: Duration.hours(1) },
            { preset: "eight_hours" as const, duration: Duration.hours(8) },
            { preset: "one_day" as const, duration: Duration.days(1) },
            { preset: "one_week" as const, duration: Duration.days(7) },
            { preset: "indefinite" as const, duration: null },
          ],
          Effect.fn(function* ({ preset, duration }) {
            const result = yield* runMutator(teamMemberClientMutators.setNotificationMute, {
              args: { teamSlug: "all-hands", preset },
              ctx,
            }).pipe(Effect.exit);

            expect(result).toStrictEqual(Exit.succeed(undefined));

            const teamMember = yield* db.teamMember
              .findFirst({
                where: { memberId: BRUNO_MEMBER_ID, team: { slug: "all-hands" } },
              })
              .pipe(Effect.andThen(Option.fromNullable));
            const mutedAt = yield* Option.fromNullable(teamMember.notificationsMutedAt);
            const expectedUntil =
              duration === null ? null : new Date(mutedAt.getTime() + Duration.toMillis(duration));

            expect(teamMember.notificationsMutedUntil).toEqual(expectedUntil);
          }),
          { discard: true },
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should mute until a typed time inside 30 days and refuse one in the past or past 30 days",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const findMember = db.teamMember
          .findFirst({ where: { memberId: BRUNO_MEMBER_ID, team: { slug: "all-hands" } } })
          .pipe(Effect.andThen(Option.fromNullable));
        const rejected = Exit.fail(
          new InvalidArgumentException({
            message: "A timed mute needs a time in the next 30 days",
            argumentName: "until",
          }),
        );

        const typed = Date.now() + Duration.toMillis(Duration.days(3));
        const refused = yield* Effect.forEach(
          [Date.now() - 60_000, Date.now() + Duration.toMillis(Duration.days(31))],
          (until) =>
            runMutator(teamMemberClientMutators.setNotificationMute, {
              args: { teamSlug: "all-hands", preset: "custom", until },
              ctx,
            }).pipe(Effect.exit),
        );

        expect(refused.every((exit) => Equal.equals(exit, rejected))).toBe(true);
        expect((yield* findMember).notificationsMutedAt).toBeNull();

        const result = yield* runMutator(teamMemberClientMutators.setNotificationMute, {
          args: { teamSlug: "all-hands", preset: "custom", until: typed },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const teamMember = yield* findMember;

        expect(teamMember.notificationsMutedAt).not.toBeNull();
        expect(teamMember.notificationsMutedUntil).toEqual(new Date(typed));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should clear both mute timestamps",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.updateMany({
          where: { memberId: BRUNO_MEMBER_ID, team: { slug: "all-hands" } },
          data: {
            notificationsMutedAt: new Date("2030-01-01T00:00:00.000Z"),
            notificationsMutedUntil: new Date("2030-01-01T08:00:00.000Z"),
          },
        });

        const result = yield* runMutator(teamMemberClientMutators.setNotificationMute, {
          args: { teamSlug: "all-hands", preset: null },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const teamMember = yield* db.teamMember
          .findFirst({
            where: { memberId: BRUNO_MEMBER_ID, team: { slug: "all-hands" } },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(teamMember.notificationsMutedAt).toBeNull();
        expect(teamMember.notificationsMutedUntil).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject an inactive circle member",
    Effect.fn(
      function* () {
        const result = yield* runMutator(teamMemberClientMutators.setNotificationMute, {
          args: { teamSlug: "frens", preset: "indefinite" },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] teamMember.setNotificationMode all", () => {
  it.effect(
    "should subscribe member to team",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Bruno subscribes to all-hands
        const mutatorResult = yield* runMutator(teamMemberClientMutators.setNotificationMode, {
          args: {
            teamSlug: "all-hands",
            notificationMode: "all",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const subscribedMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(subscribedMember.notificationMode).toBe("all");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail if user is not a member of the team",
    Effect.fn(
      function* () {
        // Fabia is not in frens team
        const mutatorResult = yield* runMutator(teamMemberClientMutators.setNotificationMode, {
          args: {
            teamSlug: "frens",
            notificationMode: "all",
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] teamMember.setNotificationMode relevant", () => {
  it.effect(
    "should unsubscribe member from team",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.updateMany({
          where: {
            memberId: BRUNO_MEMBER_ID,
            team: { slug: "all-hands" },
          },
          data: { notificationMode: "all" },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.setNotificationMode, {
          args: {
            teamSlug: "all-hands",
            notificationMode: "relevant",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const unsubscribedMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              team: { slug: "all-hands" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(unsubscribedMember.notificationMode).toBe("relevant");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail if user is not a member of the team",
    Effect.fn(
      function* () {
        // Fabia is not in frens team
        const mutatorResult = yield* runMutator(teamMemberClientMutators.setNotificationMode, {
          args: {
            teamSlug: "frens",
            notificationMode: "relevant",
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] teamMember.leave", () => {
  it.effect(
    "should disable a member without changing notification preferences",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Austin is Admin in all-hands team (private)
        yield* db.teamMember.update({
          where: { id: ALL_HANDS_ADMIN_TEAM_MEMBER_ID },
          data: {
            notificationMode: "all",
            notificationsMutedAt: new Date("2030-01-01T00:00:00.000Z"),
            notificationsMutedUntil: new Date("2030-01-08T00:00:00.000Z"),
          },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.leave, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const leftMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              teamId: ALL_HANDS_TEAM_ID,
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(leftMember.disabled).toBe(true);
        expect(leftMember.notificationMode).toBe("all");
        expect(leftMember.notificationsMutedAt).toEqual(new Date("2030-01-01T00:00:00.000Z"));
        expect(leftMember.notificationsMutedUntil).toEqual(new Date("2030-01-08T00:00:00.000Z"));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should transfer ownership to oldest admin when owner leaves",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Bruno is Owner, Austin is Admin in all-hands team
        const mutatorResult = yield* runMutator(teamMemberClientMutators.leave, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const formerOwner = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              teamId: ALL_HANDS_TEAM_ID,
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(formerOwner.disabled).toBe(true);

        // Austin (Admin) should be promoted to Owner
        const newOwner = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              teamId: ALL_HANDS_TEAM_ID,
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(newOwner.role).toBe("owner");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should skip a deactivated admin when owner leaves",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.member.update({
          where: { id: AUSTIN_MEMBER_ID },
          data: { deactivated: true },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.leave, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.teamMember.findUnique({
            where: {
              teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
            },
            select: { role: true },
          }),
        ).toEqual({ role: "owner" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should transfer ownership to oldest member when no admins exist",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Demote Austin from Admin to Member so only Members remain
        // Set Austin's createdAt later than Fabia's so Fabia is the "oldest" member
        yield* db.teamMember.update({
          where: { id: ALL_HANDS_ADMIN_TEAM_MEMBER_ID },
          data: { role: "member", createdAt: new Date(Date.now() + 5000) },
        });

        // Bruno is Owner, Fabia and Austin are Members
        const mutatorResult = yield* runMutator(teamMemberClientMutators.leave, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        // Fabia (oldest member by createdAt) should be promoted to Owner
        const newOwner = yield* db.teamMember
          .findFirst({
            where: {
              memberId: FABIA_MEMBER_ID,
              teamId: ALL_HANDS_TEAM_ID,
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(newOwner.role).toBe("owner");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should delete team when owner is the sole member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Bruno is the only member of bruno-only team
        const mutatorResult = yield* runMutator(teamMemberClientMutators.leave, {
          args: { teamId: BRUNO_TEAM_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const team = yield* db.team
          .findFirst({ where: { id: BRUNO_TEAM_ID } })
          .pipe(Effect.map(Option.fromNullable));

        expect(Option.isNone(team)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets the owner of a public circle un-join without handing it over or deleting it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({ where: { id: BRUNO_TEAM_ID }, data: { visibility: "public" } });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.leave, {
          args: { teamId: BRUNO_TEAM_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const membership = yield* db.teamMember
          .findFirst({ where: { teamId: BRUNO_TEAM_ID, memberId: BRUNO_MEMBER_ID } })
          .pipe(Effect.andThen(Option.fromNullable));
        const team = yield* db.team.findFirst({ where: { id: BRUNO_TEAM_ID } });

        expect(membership).toMatchObject({ disabled: false, joinedAt: null, role: "owner" });
        expect(team).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaving a public circle returns you to peeking and keeps your access",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({
          where: { id: FRENS_TEAM_ID },
          data: { visibility: "public" },
        });
        yield* db.teamMember.updateMany({
          where: { teamId: FRENS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
          data: { pinPosition: "a0" },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.leave, {
          args: { teamId: FRENS_TEAM_ID },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const membership = yield* db.teamMember
          .findFirst({ where: { teamId: FRENS_TEAM_ID, memberId: AUSTIN_MEMBER_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(membership).toMatchObject({
          disabled: false,
          joinedAt: null,
          pinPosition: null,
          role: "admin",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject a caller who is not an active circle member before locking",
    Effect.fn(
      function* () {
        const result = yield* runMutator(teamMemberClientMutators.leave, {
          args: { teamId: FRENS_TEAM_ID },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] teamMember.leave on everyone's circle", () => {
  it.effect(
    "refuses to let anyone leave the circle everyone in the workspace is in",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.team.update({
          where: { id: FRENS_TEAM_ID },
          data: { visibility: "public", joinPolicy: "everyone" },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.leave, {
          args: { teamId: FRENS_TEAM_ID },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new EveryoneCircleException({
              message: "Everyone in the workspace stays in this circle",
            }),
          ),
        );

        const membership = yield* db.teamMember
          .findFirst({ where: { teamId: FRENS_TEAM_ID, memberId: AUSTIN_MEMBER_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(membership).toMatchObject({ disabled: false });
        expect(membership.joinedAt).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] teamMember chat read markers", () => {
  const setLatestEntry = (latestStreamEntryId: string | null) =>
    updateTeamHead({ teamId: BRUNO_TEAM_ID, data: { latestStreamEntryId } });

  const markerOf = (memberId: string) =>
    Effect.flatMap(PrismaService, (db) =>
      db.teamMember
        .findUniqueOrThrow({
          where: { teamId_memberId: { teamId: BRUNO_TEAM_ID, memberId } },
          select: { readState: { select: { chatReadEntryId: true } } },
        })
        .pipe(Effect.map(({ readState }) => readState?.chatReadEntryId)),
    );

  it.effect(
    "starts a member added to a circle without messages at the moment they were added",
    Effect.fn(
      function* () {
        const createdAt = Date.now();

        yield* setLatestEntry(null);
        yield* runMutator(teamMemberClientMutators.add, {
          args: { createdAt, id: createId(), teamSlug: "bruno-only", memberId: FABIA_MEMBER_ID },
          ctx: BRUNO_CTX,
        });

        expect(yield* markerOf(FABIA_MEMBER_ID)).toBe(
          initialChatReadEntryId({ latestStreamEntryId: null, at: createdAt }),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "starts a member added to a circle with messages at its newest entry",
    Effect.fn(
      function* () {
        const createdAt = Date.now();
        const latest = deterministicUlid(createdAt - 60_000, "bruno-only-latest");

        yield* setLatestEntry(latest);
        yield* runMutator(teamMemberClientMutators.add, {
          args: { createdAt, id: createId(), teamSlug: "bruno-only", memberId: FABIA_MEMBER_ID },
          ctx: BRUNO_CTX,
        });

        expect(yield* markerOf(FABIA_MEMBER_ID)).toBe(latest);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "starts batch-added and re-enabled members of a circle without messages at the moment they were added",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const createdAt = Date.now();

        yield* setLatestEntry(null);
        yield* db.teamMember.create({
          data: {
            id: createId(),
            teamId: BRUNO_TEAM_ID,
            memberId: AUSTIN_MEMBER_ID,
            role: "member",
            disabled: true,
            readState: { create: { chatReadEntryId: null } },
          },
        });
        yield* runMutator(teamMemberClientMutators.batchAdd, {
          args: {
            createdAt,
            slug: "bruno-only",
            members: [
              { id: createId(), memberId: FABIA_MEMBER_ID, role: "member" },
              { id: createId(), memberId: AUSTIN_MEMBER_ID, role: "member" },
            ],
          },
          ctx: BRUNO_CTX,
        });

        const expected = initialChatReadEntryId({ latestStreamEntryId: null, at: createdAt });

        expect(yield* markerOf(FABIA_MEMBER_ID)).toBe(expected);
        expect(yield* markerOf(AUSTIN_MEMBER_ID)).toBe(expected);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
