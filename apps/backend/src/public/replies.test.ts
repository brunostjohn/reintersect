import type { ReintersectApiPrincipal } from "@reintersect/api";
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
import { BadRequestError, NotAllowedError } from "@reintersect/effect/errors";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect } from "effect";
import { createServerTestLayer, validParagraphContent } from "#__test__/index";
import { loadAccessibleReply, loadAccessibleTopLevelReply } from "#public/access";
import { loadReplyParent, replyMutationFailure, requireReplyOwnership } from "#public/replies";

const brunoPrincipal = {
  access: "readWrite",
  apiKeyId: "bruno-api-key",
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  workspaceId: REINTERSECT_ORG_ID,
} satisfies ReintersectApiPrincipal;

const fabiaPrincipal = {
  ...brunoPrincipal,
  apiKeyId: "fabia-api-key",
  memberId: FABIA_MEMBER_ID,
  userId: FABIA_USER_ID,
} satisfies ReintersectApiPrincipal;

interface CreateReplyOptions {
  readonly authorId?: string;
  readonly postId: string;
  readonly repliesToId?: string;
}

const createReply = Effect.fn("test.publicReplies.createReply")(function* ({
  authorId = BRUNO_MEMBER_ID,
  postId,
  repliesToId,
}: CreateReplyOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: { id, authorId, content: validParagraphContent, postId, repliesToId },
  });

  return id;
});

const TestLayer = createServerTestLayer({ seed: true });

describe("public reply domain rules", () => {
  it.effect(
    "accepts a same-conversation top-level parent and rejects every nesting violation",
    () =>
      Effect.gen(function* () {
        const parentReplyId = yield* createReply({ postId: testPostId(0) });
        const parent = yield* loadReplyParent({
          conversationId: testPostId(0),
          parentReplyId,
          principal: brunoPrincipal,
        });

        expect(parent.id).toBe(parentReplyId);

        const wrongConversation = yield* loadReplyParent({
          conversationId: testPostId(1),
          parentReplyId,
          principal: brunoPrincipal,
        }).pipe(Effect.flip);
        expect(wrongConversation).toMatchObject({
          _tag: "ReintersectApiReplyNotFoundError",
          path: ["parentReplyId"],
          replyId: parentReplyId,
        });

        const subreplyId = yield* createReply({
          postId: testPostId(0),
          repliesToId: parentReplyId,
        });
        const nestingError = yield* loadReplyParent({
          conversationId: testPostId(0),
          parentReplyId: subreplyId,
          principal: brunoPrincipal,
        }).pipe(Effect.flip);
        expect(nestingError).toMatchObject({
          _tag: "ReintersectApiReplyNestingLimitError",
          parentReplyId: subreplyId,
          path: ["parentReplyId"],
        });

        const concealedSubreply = yield* loadAccessibleTopLevelReply(
          subreplyId,
          brunoPrincipal,
        ).pipe(Effect.flip);
        expect(concealedSubreply).toMatchObject({
          _tag: "ReintersectApiReplyNotFoundError",
          path: ["path", "replyId"],
          replyId: subreplyId,
        });
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("conceals inaccessible replies before applying the author-only update rule", () =>
    Effect.gen(function* () {
      const privateReplyId = yield* createReply({ postId: testPostId(0) });
      const inaccessible = yield* loadAccessibleReply(privateReplyId, fabiaPrincipal).pipe(
        Effect.flip,
      );

      expect(inaccessible).toMatchObject({
        _tag: "ReintersectApiReplyNotFoundError",
        path: ["path", "replyId"],
        replyId: privateReplyId,
      });

      const visibleReplyId = yield* createReply({ postId: ALL_HANDS_DISCUSSION_POST_ID });
      const visibleReply = yield* loadAccessibleReply(visibleReplyId, fabiaPrincipal);
      const ownershipError = yield* requireReplyOwnership(visibleReply, fabiaPrincipal).pipe(
        Effect.flip,
      );

      expect(ownershipError).toMatchObject({
        _tag: "ReintersectApiReplyNotOwnedError",
        path: ["path", "replyId"],
        replyId: visibleReplyId,
      });
      yield* requireReplyOwnership(visibleReply, brunoPrincipal);
    }).pipe(Effect.provide(TestLayer)),
  );

  it("maps mutation failures to safe semantic asset or service errors", () => {
    expect(replyMutationFailure(new BadRequestError({ message: "invalid" }), [])).toMatchObject({
      _tag: "ReintersectApiInternalServerError",
      message: "The reply could not be saved.",
      path: [],
    });
    expect(
      replyMutationFailure(new NotAllowedError({ message: "unavailable" }), [
        "conflicting-asset",
        "second-asset",
      ]),
    ).toMatchObject({
      _tag: "ReintersectApiInvalidAssetReferenceError",
      assetId: "conflicting-asset",
      message: "An asset reference is unavailable.",
      path: ["content"],
      reason: "conflict",
    });
    expect(replyMutationFailure(new Error("database unavailable"), ["asset"])).toMatchObject({
      _tag: "ReintersectApiInternalServerError",
      message: "The reply could not be saved.",
      path: [],
    });
  });

  it("maps rejected reply content to a semantic document error", () => {
    const quote = new InvalidArgumentException({
      argumentName: "content",
      message: "Quotes must reference a conversation you can read",
    });
    const parent = new InvalidArgumentException({
      argumentName: "repliesToId",
      message: "Replies can only target top-level replies of the same conversation",
    });

    expect(replyMutationFailure(quote, [])).toMatchObject({
      _tag: "ReintersectApiInvalidDocumentError",
      message: "Quotes must reference a conversation you can read",
      path: ["content"],
      reason: "invalid-structure",
    });
    expect(replyMutationFailure(parent, [])).toMatchObject({
      _tag: "ReintersectApiInternalServerError",
    });
  });
});
