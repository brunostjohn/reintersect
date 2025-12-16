import { Effect, Option, Layer } from "effect";
import { it, describe, expect } from "@effect/vitest";
import { DevTools } from "@effect/experimental";
import { PrismaService } from "@reintersect/database";

import { createAllDbsLayer, ZeroPgLiteTestService } from "@/__test__/db";
import { testEffectOpenTelemetry } from "@/__test__/otel";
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

      expect(foundComment.pipe(Option.isNone)).toBe(true);
    }).pipe(
      Effect.provide(
        createAllDbsLayer({ seed: true }).pipe(
          Layer.merge(DevTools.layer()),
          Layer.merge(testEffectOpenTelemetry)
        )
      )
    )
  );
});
