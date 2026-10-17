import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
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
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit } from "effect";
import {
  createAllDbsLayer,
  runMutator,
  seedAppConversation,
  seedAppStream,
  validParagraphContent,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { postClientMutators } from "#mutations/index";

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const austin = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };
const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const notDeletable = new NotAllowedException({
  message: "Only the author or a circle admin can delete this post",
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

const postExists = Effect.fn("test.postExists")(function* (postId: string) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({ where: { id: postId } });

  return post !== null;
});

const teamPostCount = Effect.fn("test.teamPostCount")(function* (teamId: string) {
  const db = yield* PrismaService;

  const team = teamHead(
    yield* db.team.findUniqueOrThrow({ where: { id: teamId }, select: teamHeadSelect }),
  );

  return team.postCount;
});

describe("[zero.client] post.delete moderation", () => {
  it.effect(
    "lets the author delete their own conversation",
    Effect.fn(
      function* () {
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID, authorId: FABIA_MEMBER_ID });

        const result = yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: fabia,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* postExists(postId)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets the circle owner delete a member's conversation",
    Effect.fn(
      function* () {
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID, authorId: FABIA_MEMBER_ID });

        const result = yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: bruno,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* postExists(postId)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a circle admin delete another member's conversation and decrements the counter",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID, authorId: BRUNO_MEMBER_ID });
        const before = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        const result = yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: austin,
        }).pipe(Effect.exit);
        const after = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* postExists(postId)).toBe(false);
        expect(after.postCount).toBe(Math.max(0, before.postCount - 1));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a circle admin delete an unpromoted app conversation without touching the circle count",
    Effect.fn(
      function* () {
        const appStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId,
          lastAppActivityAt: new Date("2030-01-02T00:00:00.000Z"),
        });
        const postCountBefore = yield* teamPostCount(ALL_HANDS_TEAM_ID);

        const result = yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: austin,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* postExists(postId)).toBe(false);
        expect(yield* teamPostCount(ALL_HANDS_TEAM_ID)).toBe(postCountBefore);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a circle admin delete a promoted app conversation and decrements the circle count",
    Effect.fn(
      function* () {
        const appStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId,
          lastAppActivityAt: new Date("2030-01-02T00:00:00.000Z"),
        });
        const createdAt = Date.parse("2030-01-03T00:00:00.000Z");

        yield* runMutator(postClientMutators.promote, {
          args: { postId, eventId: createUlid(createdAt), createdAt, subscriberId: createId() },
          ctx: austin,
        });
        const postCountBefore = yield* teamPostCount(ALL_HANDS_TEAM_ID);

        const result = yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: austin,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* postExists(postId)).toBe(false);
        expect(yield* teamPostCount(ALL_HANDS_TEAM_ID)).toBe(postCountBefore - 1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a plain circle member deleting someone else's conversation",
    Effect.fn(
      function* () {
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID, authorId: AUSTIN_MEMBER_ID });

        const result = yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: fabia,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(notDeletable));
        expect(yield* postExists(postId)).toBe(true);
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

        const result = yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "fabia-only" },
          ctx: austin,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(notDeletable));
        expect(yield* postExists(postId)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a non-author circle admin editing a conversation",
    Effect.fn(
      function* () {
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID, authorId: FABIA_MEMBER_ID });

        const result = yield* runMutator(postClientMutators.edit, {
          args: { id: postId, title: validParagraphContent, content: validParagraphContent },
          ctx: austin,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "You can only modify your own posts" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
