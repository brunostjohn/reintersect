import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { IdError } from "@reintersect/effect/errors";
import { AssertPostIdValidError } from "@reintersect/tiptap/errors";
import { Effect, Exit } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { postServerMutators } from "#mutations/server/post";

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
            createdAt: Date.now(),
            eventId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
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
