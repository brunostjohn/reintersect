import { Effect, Exit } from "effect";
import { it, describe, expect } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  BRUNO_USER_ID,
  testPostId,
} from "@reintersect/database";
import { createId } from "@paralleldrive/cuid2";

import { createAllDbsLayer, MockConfigProvider, runMutator } from "@/__test__";

import { commentReactionServerMutators } from "./commentReaction";
import { IdError } from "@/effectUtils";

describe("[zero.server] commentReaction.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Create a comment to react to
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            postId: testPostId(0),
            content: { type: "doc", content: [] },
            authorId: BRUNO_MEMBER_ID,
          },
        });

        const mutatorResult = yield* runMutator(commentReactionServerMutators.create, {
          args: {
            id: "not-a-valid-cuid",
            commentId: comment.id,
            emoji: "👍",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new IdError({ message: "Invalid ID" })));
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
