// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect, Exit, ParseResult } from "effect";
import { createAllDbsLayer, MockConfigProvider, runMutator } from "@/__test__";
import { postReactionServerMutators } from "@/mutations/server/postReaction";

describe("[zero.server] postReaction.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(postReactionServerMutators.create, {
          args: {
            id: "not-a-valid-cuid",
            postId: testPostId(0),
            emoji: "👍",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(expect.any(ParseResult.ParseError)));
        if (Exit.isFailure(mutatorResult)) {
          expect(mutatorResult.cause.toString()).toContain("Invalid cuid2 ID");
        }
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
