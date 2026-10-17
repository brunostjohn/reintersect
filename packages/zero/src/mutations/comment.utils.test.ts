import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { updateTeamHead } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit, Option, Schema } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  createAllDbsLayer,
  runMutator,
  runTransaction,
  validParagraphContent,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { advanceReplyActivity } from "#mutations/comment.utils";
import { commentClientMutators } from "#mutations/index";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const FUTURE_ACTIVITY_ID = createUlid(Date.UTC(2099, 0, 1));

const CtidRowsSchema = Schema.Tuple(Schema.Struct({ ctid: Schema.String }));

const rowCtid = Effect.fn("test.rowCtid")(function* (table: string, id: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ${id}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
});

describe("[zero.client] comment.edit", () => {
  it.effect(
    "should edit own comment content and set editedAt",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const commentId = createId();

        // Create a comment directly in the database
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: commentId,
            postId: testPostId(0),
            content: validParagraphContent,
            authorId: BRUNO_MEMBER_ID,
          },
        });

        const updatedContent = {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Edited comment" }] }],
        };

        const editResult = yield* runMutator(commentClientMutators.edit, {
          args: { id: commentId, content: updatedContent },
          ctx,
        }).pipe(Effect.exit);

        expect(editResult).toStrictEqual(Exit.succeed(undefined));

        const edited = yield* db.teamMessageBoardPostComment
          .findFirst({ where: { id: commentId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(edited.content).toEqual(updatedContent);
        expect(edited.editedAt).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when editing another member's comment",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const commentId = createId();

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: commentId,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            content: validParagraphContent,
            authorId: BRUNO_MEMBER_ID,
          },
        });

        const editResult = yield* runMutator(commentClientMutators.edit, {
          args: { id: commentId, content: validParagraphContent },
          ctx: { ...ctx, memberId: FABIA_MEMBER_ID, userId: FABIA_USER_ID },
        }).pipe(Effect.exit);

        expect(editResult).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "You can only modify your own comments" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when editing a non-existent comment",
    Effect.fn(
      function* () {
        const editResult = yield* runMutator(commentClientMutators.edit, {
          args: { id: createId(), content: validParagraphContent },
          ctx,
        }).pipe(Effect.exit);

        expect(editResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] advanceReplyActivity", () => {
  it.effect(
    "leaves the feed event and circle untouched when the reply is older than both watermarks",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const feedEvent = yield* db.teamMessageBoardEvent.update({
          where: { postId: ALL_HANDS_DISCUSSION_POST_ID },
          data: { activitySortPath: FUTURE_ACTIVITY_ID },
        });
        const { teamId } = feedEvent;

        yield* updateTeamHead({ teamId, data: { latestActivityId: FUTURE_ACTIVITY_ID } });

        const before = {
          feedEvent: yield* rowCtid("TeamMessageBoardEvent", feedEvent.id),
          head: yield* rowCtid("TeamHead", teamId),
        };

        yield* runTransaction(
          advanceReplyActivity({
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            teamId,
            eventId: createUlid(Date.now()),
            mintedParent: false,
          }),
        );

        expect({
          feedEvent: yield* rowCtid("TeamMessageBoardEvent", feedEvent.id),
          head: yield* rowCtid("TeamHead", teamId),
        }).toStrictEqual(before);
        expect(
          yield* db.teamMessageBoardPostCounts.findUnique({
            where: { id: ALL_HANDS_DISCUSSION_POST_ID },
          }),
        ).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
