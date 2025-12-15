import { Effect, Option } from "effect";
import { it, describe } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import assert from "assert";

import { createAllDbsLayer, ZeroPgLiteTestService } from "@/__test__/db";
import { commentClientMutators } from "./comment";

describe("[zero.client] comment", () => {
  it.effect("should only delete comments that the user has access to", () =>
    Effect.gen(function* () {
      const prisma = yield* PrismaService;
      const { db } = yield* ZeroPgLiteTestService;

      const comment = yield* prisma.teamMessageBoardPostComment.create({
        data: {
          postId: "cmdofvr28000rslkayemretc8-0",
          authorId: "cmao46f7y0000slj3wzgzqbb2",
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

      yield* Effect.promise(
        async () =>
          await db.transaction(
            async (tx) =>
              await commentClientMutators.delete.fn({
                args: { id: comment.id },
                ctx: {
                  memberId: "cmao46f7y0000slj3wzgzqbb2",
                  orgId: "cmdofvr28000rslkayemretc8-0",
                  userId: "cmdofvr28000rslkayemretc8-0-bruno",
                },
                tx,
              })
          )
      );

      const foundComment = yield* prisma.teamMessageBoardPostComment
        .findFirst({
          where: {
            id: comment.id,
          },
        })
        .pipe(Effect.map(Option.fromNullable));

      assert(foundComment.pipe(Option.isNone), "Comment should be deleted");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true })))
  );
});
