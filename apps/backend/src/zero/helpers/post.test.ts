import { describe, expect, it } from "@effect/vitest";
import { BRUNO_AND_FABIA_TEAM_ID, BRUNO_MEMBER_ID, FRENS_TEAM_ID } from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "@/__test__";
import { builder } from "@/zero/builder";
import { myPostSub, postReactions } from "@/zero/helpers";

describe("postReactions", () => {
  it.effect(
    "should include reaction chain: createdByTeamMember -> member -> user",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("teamId", "=", BRUNO_AND_FABIA_TEAM_ID)
            .related("reactions", postReactions)
            .limit(5),
        );

        const postWithReactions = result.find((p) => p.reactions && p.reactions.length > 0);
        expect(postWithReactions).toBeDefined();

        if (postWithReactions && postWithReactions.reactions.length > 0) {
          const [firstReaction] = postWithReactions.reactions;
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

describe("myPostSub", () => {
  const brunoCtx = { memberId: BRUNO_MEMBER_ID };

  it.effect(
    "should return posts with subscription info",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("teamId", "=", FRENS_TEAM_ID)
            .related("subscribers", myPostSub(brunoCtx))
            .limit(1),
        );

        expect(result).toHaveLength(1);
        expect(result[0]).toHaveProperty("subscribers");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
