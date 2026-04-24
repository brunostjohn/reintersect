// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID } from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "@/__test__";
import { builder } from "@/zero/builder";
import { commentReactions, myCommentSub } from "@/zero/helpers";

describe("commentReactions", () => {
  it.effect(
    "should include reaction chain: createdByTeamMember -> member -> user",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPostComment.related("reactions", commentReactions).limit(10),
        );

        const commentWithReactions = result.find((c) => c.reactions && c.reactions.length > 0);
        expect(commentWithReactions).toBeDefined();

        if (commentWithReactions && commentWithReactions.reactions.length > 0) {
          const [firstReaction] = commentWithReactions.reactions;
          expect(firstReaction?.createdByTeamMember).toBeDefined();
          expect(firstReaction?.createdByTeamMember?.member).toBeDefined();
          expect(firstReaction?.createdByTeamMember?.member?.user).toBeDefined();
        }
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("myCommentSub", () => {
  const brunoCtx = { memberId: BRUNO_MEMBER_ID };

  it.effect(
    "should return comments with subscription info",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPostComment
            .related("subscribers", myCommentSub(brunoCtx))
            .limit(1),
        );

        expect(result).toHaveLength(1);
        expect(result[0]).toHaveProperty("subscribers");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
