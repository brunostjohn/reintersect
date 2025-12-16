import { Effect, Exit, Option } from "effect";
import { it, describe, expect } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  BRUNO_USER_ID,
  testPostId,
  FABIA_USER_ID,
  FABIA_MEMBER_ID,
} from "@reintersect/database";

import { createAllDbsLayer, runMutator } from "@/__test__";
import { NoSuchElementException } from "effect/Cause";

import { commentClientMutators } from "./comment";

describe("[zero.client] comment.delete", () => {
  it.effect(
    "should successfully delete comments that the user has access to",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(0),
            authorId: BRUNO_MEMBER_ID,
            content: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Test commesnt" }],
                },
              ],
            },
          },
        });

        const mutatorResult = yield* runMutator(commentClientMutators.delete, {
          args: { id: comment.id },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const foundComment = yield* db.teamMessageBoardPostComment
          .findFirst({
            where: {
              id: comment.id,
            },
          })
          .pipe(Effect.map(Option.fromNullable));

        expect(foundComment.pipe(Option.isNone)).toBe(true);
      },
      (effect) => effect.pipe(Effect.provide(createAllDbsLayer({ seed: true })))
    )
  );

  it.effect(
    "should fail to delete comments that the user does not have access to",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: testPostId(0),
            authorId: BRUNO_MEMBER_ID,
            content: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Test commesnt" }],
                },
              ],
            },
          },
        });

        const mutatorResult = yield* runMutator(commentClientMutators.delete, {
          args: { id: comment.id },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      (effect) => effect.pipe(Effect.provide(createAllDbsLayer({ seed: true })))
    )
  );
});
