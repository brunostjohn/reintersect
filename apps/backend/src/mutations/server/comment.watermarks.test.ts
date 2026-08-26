import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";

const EMPTY_DOC = { type: "doc", content: [] };

const createRootComment = Effect.fn("createRootComment")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment.create({
    data: {
      authorId: AUSTIN_MEMBER_ID,
      content: EMPTY_DOC,
      createdAt: new Date(1000),
      postId,
    },
  });
});

describe("[zero.server] comment.markManyAsRead", () => {
  it.effect(
    "authoritatively advances a watermark",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const root = yield* createRootComment(postId);

        const result = yield* runMutator(commentServerMutators.markManyAsRead, {
          args: {
            postId,
            post: { seenReplyId: root.id, subscriberId: createId() },
            threads: [],
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const subscriber = yield* db.teamMessageBoardPostSubscriber
          .findFirst({
            where: { postId, teamMember: { memberId: BRUNO_MEMBER_ID } },
          })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(subscriber.lastSeenReplyId).toBe(root.id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "ignores a watermark from a caller without post access",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const root = yield* createRootComment(postId);

        const result = yield* runMutator(commentServerMutators.markManyAsRead, {
          args: {
            postId,
            post: { seenReplyId: root.id, subscriberId: createId() },
            threads: [],
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.teamMessageBoardPostSubscriber.findFirst({
            where: { postId, teamMember: { memberId: FABIA_MEMBER_ID } },
          }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "ignores a watermark after its post is gone",
    Effect.fn(
      function* () {
        const result = yield* runMutator(commentServerMutators.markManyAsRead, {
          args: {
            postId: "deleted-post",
            post: { seenReplyId: createId(), subscriberId: createId() },
            threads: [],
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
