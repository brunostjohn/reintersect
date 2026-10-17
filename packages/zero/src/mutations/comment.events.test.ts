import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  postCounts,
  postCountsSelect,
  teamHead,
  teamHeadSelect,
} from "@reintersect/database/turnState";
import { buildSortPath, createUlid, deterministicUlid } from "@reintersect/database/ulid";
import { Effect, Exit, Option } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { commentClientMutators } from "#mutations/index";

const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const content = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "an event-era reply" }] }],
};

const createArgs = (overrides?: { eventId?: string; repliesToId?: string }) => {
  const createdAt = Date.now();

  return {
    id: createId(),
    postId: ALL_HANDS_DISCUSSION_POST_ID,
    content,
    createdAt,
    eventId: createUlid(createdAt),
    threadSubscriberId: createId(),
    postSubscriberId: createId(),
    ...overrides,
  };
};

describe("[zero.client] comment.create events", () => {
  it.effect(
    "writes a top-level event and bumps both counters",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const before = postCounts(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: ALL_HANDS_DISCUSSION_POST_ID },
            select: postCountsSelect,
          }),
        );

        const args = createArgs();
        yield* runMutator(commentClientMutators.create, { args, ctx });

        const event = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { id: args.eventId },
        });
        expect(event.replyId).toBe(args.id);
        expect(event.parentId).toBeNull();
        expect(event.sortPath).toBe(args.eventId);
        expect(event.rootPostId).toBe(ALL_HANDS_DISCUSSION_POST_ID);

        const feedEvent = yield* db.teamMessageBoardEvent.findUniqueOrThrow({
          where: { postId: ALL_HANDS_DISCUSSION_POST_ID },
        });
        const team = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: feedEvent.teamId },
            select: teamHeadSelect,
          }),
        );
        expect(feedEvent.activitySortPath).toBe(args.eventId);
        expect(team.latestActivityId).toBe(args.eventId);

        const after = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: ALL_HANDS_DISCUSSION_POST_ID },
        });
        expect(after.commentCount).toBe(before.commentCount + 1);
        expect(after.eventCount).toBe(before.eventCount + 1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "nests a subreply's event under its parent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const parentArgs = createArgs();
        yield* runMutator(commentClientMutators.create, { args: parentArgs, ctx });

        const childArgs = createArgs({ repliesToId: parentArgs.id });
        yield* runMutator(commentClientMutators.create, { args: childArgs, ctx });

        const childEvent = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { id: childArgs.eventId },
        });
        expect(childEvent.parentId).toBe(parentArgs.eventId);
        expect(childEvent.sortPath).toBe(buildSortPath(parentArgs.eventId, childArgs.eventId));

        const feedEvent = yield* db.teamMessageBoardEvent.findUniqueOrThrow({
          where: { postId: ALL_HANDS_DISCUSSION_POST_ID },
        });
        const team = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: feedEvent.teamId },
            select: teamHeadSelect,
          }),
        );
        expect(feedEvent.activitySortPath).toBe(childArgs.eventId);
        expect(team.latestActivityId).toBe(childArgs.eventId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps newer activity when an older reply is applied later",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const laterArgs = createArgs({ eventId: createUlid(Date.now() + 2000) });
        const olderArgs = createArgs({ eventId: createUlid(Date.now() + 1000) });

        yield* runMutator(commentClientMutators.create, { args: laterArgs, ctx });
        yield* runMutator(commentClientMutators.create, { args: olderArgs, ctx });

        const feedEvent = yield* db.teamMessageBoardEvent.findUniqueOrThrow({
          where: { postId: ALL_HANDS_DISCUSSION_POST_ID },
        });
        const team = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: feedEvent.teamId },
            select: teamHeadSelect,
          }),
        );
        expect(feedEvent.activitySortPath).toBe(laterArgs.eventId);
        expect(team.latestActivityId).toBe(laterArgs.eventId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lazily mints a deterministic event for a pre-event-era parent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const parentArgs = createArgs();
        yield* runMutator(commentClientMutators.create, { args: parentArgs, ctx });
        yield* db.teamMessageBoardPostEvent.delete({ where: { id: parentArgs.eventId } });

        const childArgs = createArgs({ repliesToId: parentArgs.id });
        yield* runMutator(commentClientMutators.create, { args: childArgs, ctx });

        const parentComment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: parentArgs.id },
          select: { createdAt: true },
        });
        const expectedParentEventId = deterministicUlid(
          parentComment.createdAt.getTime(),
          parentArgs.id,
        );

        const mintedParent = yield* db.teamMessageBoardPostEvent
          .findUnique({ where: { replyId: parentArgs.id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(mintedParent.id).toBe(expectedParentEventId);

        const childEvent = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { id: childArgs.eventId },
        });
        expect(childEvent.parentId).toBe(expectedParentEventId);
        expect(childEvent.sortPath).toBe(buildSortPath(expectedParentEventId, childArgs.eventId));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects replies to subreplies",
    Effect.fn(
      function* () {
        const parentArgs = createArgs();
        yield* runMutator(commentClientMutators.create, { args: parentArgs, ctx });

        const childArgs = createArgs({ repliesToId: parentArgs.id });
        yield* runMutator(commentClientMutators.create, { args: childArgs, ctx });

        const grandchildArgs = createArgs({ repliesToId: childArgs.id });
        const exit = yield* runMutator(commentClientMutators.create, {
          args: grandchildArgs,
          ctx,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(exit)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "deleting a parent removes its event subtree and shrinks counters",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const parentArgs = createArgs();
        yield* runMutator(commentClientMutators.create, { args: parentArgs, ctx });
        const childArgs = createArgs({ repliesToId: parentArgs.id });
        yield* runMutator(commentClientMutators.create, { args: childArgs, ctx });

        const before = postCounts(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: ALL_HANDS_DISCUSSION_POST_ID },
            select: postCountsSelect,
          }),
        );
        const feedEventBefore = yield* db.teamMessageBoardEvent.findUniqueOrThrow({
          where: { postId: ALL_HANDS_DISCUSSION_POST_ID },
        });
        const teamBefore = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: feedEventBefore.teamId },
            select: teamHeadSelect,
          }),
        );

        yield* runMutator(commentClientMutators.delete, { args: { id: parentArgs.id }, ctx });

        const after = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: ALL_HANDS_DISCUSSION_POST_ID },
        });
        expect(after.commentCount).toBe(before.commentCount - 2);
        expect(after.eventCount).toBe(before.eventCount - 2);

        const feedEventAfter = yield* db.teamMessageBoardEvent.findUniqueOrThrow({
          where: { postId: ALL_HANDS_DISCUSSION_POST_ID },
        });
        const teamAfter = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: feedEventAfter.teamId },
            select: teamHeadSelect,
          }),
        );
        expect(feedEventAfter.activitySortPath).toBe(feedEventBefore.activitySortPath);
        expect(teamAfter.latestActivityId).toBe(teamBefore.latestActivityId);

        const parentEvent = yield* db.teamMessageBoardPostEvent.findUnique({
          where: { id: parentArgs.eventId },
        });
        const childEvent = yield* db.teamMessageBoardPostEvent.findUnique({
          where: { id: childArgs.eventId },
        });
        expect(parentEvent).toBeNull();
        expect(childEvent).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
