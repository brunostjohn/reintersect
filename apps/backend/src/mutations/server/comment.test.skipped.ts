import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { IdError } from "@reintersect/effect/errors";
import { createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { Effect, Exit } from "effect";
import { commentServerMutators } from "#mutations/server/comment";

describe("[zero.server] comment.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: Date.now(),
            eventId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
            threadSubscriberId: "placeholder",
            postSubscriberId: "placeholder",
            id: "not-a-valid-cuid",
            postId: testPostId(0),
            content: { type: "doc", content: [] },
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new IdError({ message: "Invalid ID" })));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
