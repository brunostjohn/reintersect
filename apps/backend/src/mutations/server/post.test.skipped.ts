import { Effect, Exit } from "effect";
import { it, describe, expect } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  REINTERSECT_ORG_ID,
  BRUNO_USER_ID,
  testPostId,
} from "@reintersect/database";
import { createId } from "@paralleldrive/cuid2";

import { createAllDbsLayer, runMutator } from "@/__test__";

import { postServerMutators } from "./post";
import { IdError } from "@/effectUtils";
import { AssertPostIdValidError } from "@/postUtils";

describe("[zero.server] post.subscribeComments", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(postServerMutators.subscribeComments, {
          args: {
            id: "not-a-valid-cuid",
            postId: testPostId(0),
            receiveNotifications: true,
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

describe("[zero.server] post.delete", () => {
  it.effect(
    "should fail with invalid CUID for postId",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(postServerMutators.delete, {
          args: {
            postId: "not-a-valid-cuid",
            teamSlug: "frens",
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

describe("[zero.server] post.create", () => {
  it.effect(
    "should fail with invalid post ID format",
    Effect.fn(
      function* () {
        // Post ID should be {slugified-title}-{8-char-alphanumeric}
        // Using a plain CUID will fail the format validation
        const mutatorResult = yield* runMutator(postServerMutators.create, {
          args: {
            id: createId(), // Valid CUID but wrong format for post
            title: { type: "doc", content: [{ type: "text", text: "Test Title" }] },
            content: { type: "doc", content: [] },
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new AssertPostIdValidError({ message: "Invalid post id" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
