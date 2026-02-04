import { Effect, Exit } from "effect";
import { it, describe, expect } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  REINTERSECT_ORG_ID,
  BRUNO_USER_ID,
  testPostId,
} from "@reintersect/database";

import { createAllDbsLayer, runMutator } from "@/__test__";

import { commentServerMutators } from "./comment";
import { IdError } from "@/effectUtils";

describe("[zero.server] comment.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(commentServerMutators.create, {
          args: {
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
