import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { updateTeamHead } from "@reintersect/database/turnState";
import { createUlid, deterministicUlid } from "@reintersect/database/ulid";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { TransactionService } from "@reintersect/effect/clientServices";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, type Context, Effect, Ref } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  runMutator,
  runTransaction,
  validParagraphContent,
} from "#__test__/index";
import { loadActivityBySubject } from "#mutations/activityRow";
import { removeStreamEntries } from "#mutations/circleChat/surface";
import {
  advanceReadState,
  advanceTeamHead,
  ensureTeamHead,
  ensureTeamMemberReadState,
} from "#mutations/circleState";
import { advanceReplyActivity, insertReplyEventRows } from "#mutations/comment.utils";
import { postClientMutators } from "#mutations/post";
import { adjustPostCounts, ensureConversationState, ensurePostCounts } from "#mutations/turnState";

type TransactionMutate = Context.Tag.Service<typeof TransactionService>["mutate"];

type TeamHeadUpdateValue = Parameters<TransactionMutate["teamHead"]["update"]>[0];

const LEGACY = deterministicUlid(Date.UTC(2020, 1, 1), "legacy");

const LATER = deterministicUlid(Date.UTC(2020, 2, 1), "later");

const LEGACY_UPDATED_AT = new Date(Date.UTC(2020, 0, 1));

const REMOVED_HEAD = deterministicUlid(Date.UTC(2099, 0, 1), "removed-head");

const traced = <A, E, R>(effect: Effect.Effect<A, E, R>, steps: Ref.Ref<ReadonlyArray<string>>) =>
  Effect.flatMap(TransactionService, (tx) =>
    Effect.provideService(effect, TransactionService, {
      ...tx,
      lockForUpdate: (target) =>
        Ref.update(steps, Array.append(`lock:${target.table}`)).pipe(
          Effect.andThen(tx.lockForUpdate(target)),
        ),
      run: (query, options) =>
        Ref.update(steps, Array.append(`read:${asQueryInternals(query).ast.table}`)).pipe(
          Effect.andThen(tx.run(query, options)),
        ),
    }),
  );

const capturingHeadUpdates = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  updates: Ref.Ref<ReadonlyArray<TeamHeadUpdateValue>>,
) =>
  Effect.flatMap(TransactionService, (tx) => {
    const { teamHead } = tx.mutate;
    const mutate = {
      teamHead: {
        ...teamHead,
        update: (value: TeamHeadUpdateValue) =>
          Ref.update(updates, Array.append(value)).pipe(Effect.andThen(teamHead.update(value))),
      },
    };

    return Effect.provideService(effect, TransactionService, {
      ...tx,
      mutate: mutate as unknown as TransactionMutate,
    });
  });

const brunoAllHandsMembership = Effect.gen(function* () {
  const db = yield* PrismaService;

  const membership = yield* db.teamMember.findUniqueOrThrow({
    where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID } },
    select: { id: true },
  });

  return membership.id;
});

describe("[zero.server] side rows lock before they are read", () => {
  it.effect("locks an Activity row and reads it again before applying an act to it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const steps = yield* Ref.make<ReadonlyArray<string>>([]);
      const subjectKey = activitySubjectKey("conversation", ALL_HANDS_DISCUSSION_POST_ID);

      yield* db.activityItem.create({
        data: {
          memberId: BRUNO_MEMBER_ID,
          subjectKey,
          subjectKind: "conversation",
          subjectId: ALL_HANDS_DISCUSSION_POST_ID,
          tier: "worthKnowing",
          reason: "inConversation",
          reasonAt: new Date(0),
          lastEventAt: new Date(0),
          unread: true,
        },
      });
      yield* runTransaction(traced(loadActivityBySubject(BRUNO_MEMBER_ID, subjectKey), steps));

      expect(yield* Ref.get(steps)).toStrictEqual([
        "read:activityItem",
        "lock:ActivityItem",
        "read:activityItem",
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("locks the team head before reading it", () =>
    Effect.gen(function* () {
      const steps = yield* Ref.make<ReadonlyArray<string>>([]);

      yield* runTransaction(ensureTeamHead(ALL_HANDS_TEAM_ID));
      yield* runTransaction(traced(ensureTeamHead(ALL_HANDS_TEAM_ID), steps));

      expect(yield* Ref.get(steps)).toStrictEqual(["lock:TeamHead", "read:teamHead"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("locks the team, then the head again, before creating a missing head", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const steps = yield* Ref.make<ReadonlyArray<string>>([]);

      yield* db.teamHead.deleteMany({ where: { id: ALL_HANDS_TEAM_ID } });
      yield* runTransaction(traced(ensureTeamHead(ALL_HANDS_TEAM_ID), steps));

      expect(yield* Ref.get(steps)).toStrictEqual([
        "lock:TeamHead",
        "read:teamHead",
        "lock:Team",
        "lock:TeamHead",
        "read:teamHead",
        "read:team",
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("locks the read state before reading it, also when advancing it", () =>
    Effect.gen(function* () {
      const ensureSteps = yield* Ref.make<ReadonlyArray<string>>([]);
      const advanceSteps = yield* Ref.make<ReadonlyArray<string>>([]);

      const teamMemberId = yield* brunoAllHandsMembership;

      yield* runTransaction(ensureTeamMemberReadState(teamMemberId));
      yield* runTransaction(traced(ensureTeamMemberReadState(teamMemberId), ensureSteps));
      yield* runTransaction(
        traced(advanceReadState({ teamMemberId, chatReadEntryId: LATER }), advanceSteps),
      );

      expect(yield* Ref.get(ensureSteps)).toStrictEqual([
        "lock:TeamMemberReadState",
        "read:teamMemberReadState",
      ]);
      expect(Array.take(yield* Ref.get(advanceSteps), 2)).toStrictEqual([
        "lock:TeamMemberReadState",
        "read:teamMemberReadState",
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("locks the post counts before reading them, also when adjusting them", () =>
    Effect.gen(function* () {
      const ensureSteps = yield* Ref.make<ReadonlyArray<string>>([]);
      const adjustSteps = yield* Ref.make<ReadonlyArray<string>>([]);

      yield* runTransaction(ensurePostCounts(ALL_HANDS_DISCUSSION_POST_ID));
      yield* runTransaction(traced(ensurePostCounts(ALL_HANDS_DISCUSSION_POST_ID), ensureSteps));
      yield* runTransaction(
        traced(
          adjustPostCounts({
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            commentDelta: 1,
            eventDelta: 1,
          }),
          adjustSteps,
        ),
      );

      expect(yield* Ref.get(ensureSteps)).toStrictEqual([
        "lock:TeamMessageBoardPostCounts",
        "read:teamMessageBoardPostCounts",
      ]);
      expect(Array.take(yield* Ref.get(adjustSteps), 2)).toStrictEqual([
        "lock:TeamMessageBoardPostCounts",
        "read:teamMessageBoardPostCounts",
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("locks the conversation state before reading it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const steps = yield* Ref.make<ReadonlyArray<string>>([]);

      const conversationId = createId();

      yield* db.memberAgentConversation.create({
        data: {
          id: conversationId,
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          updatedAt: LEGACY_UPDATED_AT,
          legacyEventCount: 0,
          legacyMessageCount: 0,
        },
      });
      yield* runTransaction(ensureConversationState(conversationId));
      yield* runTransaction(traced(ensureConversationState(conversationId), steps));

      expect(yield* Ref.get(steps)).toStrictEqual([
        "lock:MemberAgentConversationState",
        "read:memberAgentConversationState",
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("takes the post counts before the team head on a reply", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const steps = yield* Ref.make<ReadonlyArray<string>>([]);

      const { teamId } = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
        select: { teamId: true },
      });
      const eventId = createUlid(Date.now());

      yield* runTransaction(
        traced(
          insertReplyEventRows({
            id: createId(),
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            teamId,
            content: validParagraphContent,
            createdAt: Date.now(),
            eventId,
            authorId: BRUNO_MEMBER_ID,
            triggeredByMemberId: null,
            streamEntry: "byCaller",
          }).pipe(
            Effect.andThen(({ mintedParent }) =>
              advanceReplyActivity({
                postId: ALL_HANDS_DISCUSSION_POST_ID,
                teamId,
                eventId,
                mintedParent,
              }),
            ),
          ),
          steps,
        ),
      );

      const taken = yield* Ref.get(steps);

      expect(taken[0]).toBe("lock:TeamMessageBoardPostCounts");
      expect(taken).toContain("lock:TeamHead");
      expect(taken.indexOf("lock:TeamMessageBoardPostCounts")).toBeLessThan(
        taken.indexOf("lock:TeamHead"),
      );
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("takes the post counts before the team head when a conversation is deleted", () =>
    Effect.gen(function* () {
      const steps = yield* Ref.make<ReadonlyArray<string>>([]);

      const postId = createId();
      const createdAt = Date.now();

      yield* runMutator(postClientMutators.create, {
        args: {
          id: postId,
          teamSlug: "all-hands",
          title: textDocument("Launch plan"),
          content: textDocument("Kick-off notes"),
          createdAt,
          eventId: createUlid(createdAt),
        },
        ctx: BRUNO_CTX,
      });
      yield* runTransaction(
        traced(
          postClientMutators.delete.effect({
            args: { postId, teamSlug: "all-hands" },
            ctx: BRUNO_CTX,
          }),
          steps,
        ),
      );

      const taken = yield* Ref.get(steps);

      expect(taken).toContain("lock:TeamMessageBoardPostCounts");
      expect(taken).toContain("lock:TeamHead");
      expect(taken.indexOf("lock:TeamMessageBoardPost")).toBeLessThan(
        taken.indexOf("lock:TeamMessageBoardPostCounts"),
      );
      expect(taken.indexOf("lock:TeamMessageBoardPostCounts")).toBeLessThan(
        taken.indexOf("lock:TeamHead"),
      );
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("[zero.server] removeStreamEntries decides from the locked head", () => {
  it.effect("takes no lock when there is nothing to remove", () =>
    Effect.gen(function* () {
      const steps = yield* Ref.make<ReadonlyArray<string>>([]);

      yield* runTransaction(
        traced(removeStreamEntries({ teamId: ALL_HANDS_TEAM_ID, entries: [] }), steps),
      );

      expect(yield* Ref.get(steps)).toStrictEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("locks the head before reading it and leaves a head that wasn't removed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const steps = yield* Ref.make<ReadonlyArray<string>>([]);

      yield* updateTeamHead({
        teamId: ALL_HANDS_TEAM_ID,
        data: { latestStreamEntryId: REMOVED_HEAD },
      });
      yield* runTransaction(
        traced(removeStreamEntries({ teamId: ALL_HANDS_TEAM_ID, entries: [{ id: LATER }] }), steps),
      );

      const head = yield* db.teamHead.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });

      expect(yield* Ref.get(steps)).toStrictEqual(["lock:TeamHead", "read:teamHead"]);
      expect(head.latestStreamEntryId).toBe(REMOVED_HEAD);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("finds the remaining entry only after the head is locked", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const steps = yield* Ref.make<ReadonlyArray<string>>([]);

      yield* updateTeamHead({
        teamId: ALL_HANDS_TEAM_ID,
        data: { latestStreamEntryId: REMOVED_HEAD },
      });

      const remaining = yield* db.circleStreamEntry.findFirst({
        where: { teamId: ALL_HANDS_TEAM_ID, id: { not: REMOVED_HEAD } },
        orderBy: { id: "desc" },
        select: { id: true },
      });

      yield* runTransaction(
        traced(
          removeStreamEntries({ teamId: ALL_HANDS_TEAM_ID, entries: [{ id: REMOVED_HEAD }] }),
          steps,
        ),
      );

      const head = yield* db.teamHead.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });

      expect(yield* Ref.get(steps)).toStrictEqual([
        "lock:TeamHead",
        "read:teamHead",
        "read:circleStreamEntry",
        "lock:TeamHead",
        "read:teamHead",
      ]);
      expect(head.latestStreamEntryId).toBe(remaining?.id ?? null);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("[zero.server] advanceTeamHead writes only the watermark that moved", () => {
  it.effect("leaves the stream head out of an activity advance and the reverse", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const activityUpdates = yield* Ref.make<ReadonlyArray<TeamHeadUpdateValue>>([]);
      const streamUpdates = yield* Ref.make<ReadonlyArray<TeamHeadUpdateValue>>([]);

      yield* updateTeamHead({
        teamId: ALL_HANDS_TEAM_ID,
        data: { latestStreamEntryId: LEGACY, latestActivityId: LEGACY },
      });
      yield* runTransaction(
        capturingHeadUpdates(
          advanceTeamHead({ teamId: ALL_HANDS_TEAM_ID, activityId: LATER }),
          activityUpdates,
        ),
      );
      yield* runTransaction(
        capturingHeadUpdates(
          advanceTeamHead({ teamId: ALL_HANDS_TEAM_ID, streamEntryId: LATER, activityId: LEGACY }),
          streamUpdates,
        ),
      );

      const [activityUpdate] = yield* Ref.get(activityUpdates);
      const [streamUpdate] = yield* Ref.get(streamUpdates);

      const head = yield* db.teamHead.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } });

      expect(yield* Ref.get(activityUpdates)).toHaveLength(1);
      expect(activityUpdate).toMatchObject({ id: ALL_HANDS_TEAM_ID, latestActivityId: LATER });
      expect(activityUpdate).not.toHaveProperty("latestStreamEntryId");
      expect(yield* Ref.get(streamUpdates)).toHaveLength(1);
      expect(streamUpdate).toMatchObject({ id: ALL_HANDS_TEAM_ID, latestStreamEntryId: LATER });
      expect(streamUpdate).not.toHaveProperty("latestActivityId");
      expect(head).toMatchObject({ latestStreamEntryId: LATER, latestActivityId: LATER });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
