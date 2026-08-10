import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_DISCUSSION_POST_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer } from "#__test__/index";

describe("[zero] seeded comments", () => {
  it.effect(
    "only nests replies under top-level comments",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const comments = yield* db.teamMessageBoardPostComment.findMany({
          where: { postId: ALL_HANDS_DISCUSSION_POST_ID },
          select: { id: true, repliesToId: true },
        });
        const parentById = new Map(comments.map(({ id, repliesToId }) => [id, repliesToId]));
        const replies = comments.filter(({ repliesToId }) => repliesToId !== null);
        const invalidReplies = replies.filter(
          ({ repliesToId }) => repliesToId !== null && parentById.get(repliesToId) !== null,
        );

        expect(replies.length).toBeGreaterThan(0);
        expect(invalidReplies).toEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
