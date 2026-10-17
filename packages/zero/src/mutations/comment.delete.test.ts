import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Effect, Exit } from "effect";
import {
  appStreamActorId,
  createAllDbsLayer,
  runMutator,
  seedAppConversation,
  seedAppStream,
  validParagraphContent,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { commentClientMutators } from "#mutations/index";

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const austin = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };
const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const LAST_REPLY_AT = new Date("2030-01-03T00:00:05.000Z");

const notDeletable = new NotAllowedException({
  message: "Only the author or a circle admin can delete this reply",
});

interface SeedPostOptions {
  teamId: string;
  authorId: string;
}

const seedPost = Effect.fn("test.seedPost")(function* ({ teamId, authorId }: SeedPostOptions) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.create({
    data: { teamId, authorId, title: validParagraphContent, content: validParagraphContent },
  });

  return post.id;
});

interface SeedReplyOptions {
  postId: string;
  authorId: string;
  repliesToId?: string;
}

const seedReply = Effect.fn("test.seedReply")(function* ({
  postId,
  authorId,
  repliesToId,
}: SeedReplyOptions) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.create({
    data: { postId, authorId, repliesToId, content: validParagraphContent },
  });

  return reply.id;
});

interface SeedTopLevelReplyOptions {
  postId: string;
  authorId: string;
  createdAt: number;
}

const seedTopLevelReply = Effect.fn("test.seedTopLevelReply")(function* ({
  postId,
  authorId,
  createdAt,
}: SeedTopLevelReplyOptions) {
  const db = yield* PrismaService;
  const eventId = createUlid(createdAt);

  const reply = yield* db.teamMessageBoardPostComment.create({
    data: { postId, authorId, content: validParagraphContent, createdAt: new Date(createdAt) },
  });
  yield* db.teamMessageBoardPostEvent.create({
    data: { id: eventId, kind: "reply", rootPostId: postId, sortPath: eventId, replyId: reply.id },
  });

  return reply.id;
});

const postCounters = Effect.fn("test.postCounters")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
    where: { id: postId },
    select: { appEventCount: true, commentCount: true, eventCount: true, updatedAt: true },
  });
});

const replyExists = Effect.fn("test.replyExists")(function* (replyId: string) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.findUnique({ where: { id: replyId } });

  return reply !== null;
});

describe("[zero.client] comment.delete moderation", () => {
  it.effect(
    "lets the author delete their own reply",
    Effect.fn(
      function* () {
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID, authorId: BRUNO_MEMBER_ID });
        const replyId = yield* seedReply({ postId, authorId: FABIA_MEMBER_ID });

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: replyId },
          ctx: fabia,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* replyExists(replyId)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets the circle owner delete a member's reply",
    Effect.fn(
      function* () {
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID, authorId: FABIA_MEMBER_ID });
        const replyId = yield* seedReply({ postId, authorId: FABIA_MEMBER_ID });

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: replyId },
          ctx: bruno,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* replyExists(replyId)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets the circle owner delete a member's subreply",
    Effect.fn(
      function* () {
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID, authorId: FABIA_MEMBER_ID });
        const parentId = yield* seedReply({ postId, authorId: AUSTIN_MEMBER_ID });
        const subreplyId = yield* seedReply({
          postId,
          authorId: FABIA_MEMBER_ID,
          repliesToId: parentId,
        });

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: subreplyId },
          ctx: bruno,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* replyExists(subreplyId)).toBe(false);
        expect(yield* replyExists(parentId)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a circle admin delete another member's reply",
    Effect.fn(
      function* () {
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID, authorId: FABIA_MEMBER_ID });
        const replyId = yield* seedReply({ postId, authorId: BRUNO_MEMBER_ID });

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: replyId },
          ctx: austin,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* replyExists(replyId)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a circle admin delete a reply on an app-authored conversation",
    Effect.fn(
      function* () {
        const appStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId,
          lastAppActivityAt: new Date("2030-01-02T00:00:00.000Z"),
        });
        const replyId = yield* seedReply({ postId, authorId: FABIA_MEMBER_ID });

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: replyId },
          ctx: austin,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* replyExists(replyId)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "decrements the app event count only for removed app replies",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const appStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId,
          lastAppActivityAt: new Date("2030-01-02T00:00:00.000Z"),
        });
        const firstReplyAt = Date.parse("2030-01-03T00:00:00.000Z");
        const appReplyIds = yield* Effect.forEach(Array.range(0, 4), (offset) =>
          seedTopLevelReply({
            postId,
            authorId: appStreamActorId(appStreamId),
            createdAt: firstReplyAt + offset,
          }),
        );
        const memberReplyId = yield* seedTopLevelReply({
          postId,
          authorId: FABIA_MEMBER_ID,
          createdAt: firstReplyAt + 5,
        });

        const seeded = {
          appEventCount: 5,
          commentCount: 6,
          eventCount: 6,
          updatedAt: LAST_REPLY_AT,
        };

        yield* db.teamMessageBoardPostCounts.upsert({
          where: { id: postId },
          create: { id: postId, ...seeded },
          update: seeded,
        });

        yield* Effect.forEach(appReplyIds.slice(0, 2), (id) =>
          runMutator(commentClientMutators.delete, { args: { id }, ctx: austin }),
        );

        expect(yield* postCounters(postId)).toStrictEqual({
          appEventCount: 3,
          commentCount: 4,
          eventCount: 4,
          updatedAt: LAST_REPLY_AT,
        });

        yield* runMutator(commentClientMutators.delete, {
          args: { id: memberReplyId },
          ctx: austin,
        });

        expect(yield* postCounters(postId)).toStrictEqual({
          appEventCount: 3,
          commentCount: 3,
          eventCount: 3,
          updatedAt: LAST_REPLY_AT,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a plain circle member deleting someone else's subreply",
    Effect.fn(
      function* () {
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID, authorId: FABIA_MEMBER_ID });
        const parentId = yield* seedReply({ postId, authorId: FABIA_MEMBER_ID });
        const subreplyId = yield* seedReply({
          postId,
          authorId: AUSTIN_MEMBER_ID,
          repliesToId: parentId,
        });

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: subreplyId },
          ctx: fabia,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(notDeletable));
        expect(yield* replyExists(subreplyId)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects an admin of another circle who is only a member here",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.create({
          data: { teamId: FABIA_TEAM_ID, memberId: AUSTIN_MEMBER_ID, role: "member" },
        });
        const postId = yield* seedPost({ teamId: FABIA_TEAM_ID, authorId: FABIA_MEMBER_ID });
        const replyId = yield* seedReply({ postId, authorId: FABIA_MEMBER_ID });

        const result = yield* runMutator(commentClientMutators.delete, {
          args: { id: replyId },
          ctx: austin,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(notDeletable));
        expect(yield* replyExists(replyId)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a non-author circle admin editing a reply",
    Effect.fn(
      function* () {
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID, authorId: FABIA_MEMBER_ID });
        const replyId = yield* seedReply({ postId, authorId: FABIA_MEMBER_ID });

        const result = yield* runMutator(commentClientMutators.edit, {
          args: { id: replyId, content: validParagraphContent },
          ctx: austin,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "You can only modify your own comments" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
