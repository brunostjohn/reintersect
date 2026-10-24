import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
  DECISION_DEMO_POST_ID,
  DECISION_DEMO_PUSHBACK_REPLY_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, emptyParagraphContent, runZQL } from "#__test__/index";
import { postQueries } from "#queries/posts";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  orgId: REINTERSECT_ORG_ID,
};

const CITATIONS = [
  {
    kind: "decision",
    decisionId: "decision-activation-metric",
    postId: DECISION_DEMO_POST_ID,
    teamSlug: "all-hands",
    title: "Keep the activation metric as it is",
    permalink: "https://app.reintersect.com/circles/all-hands/conversation/decision-demo",
  },
];

interface SeedHintOptions {
  postId: string;
  replyId: string;
  status?: "answered" | "failed";
}

const seedHint = ({ postId, replyId, status = "answered" }: SeedHintOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.postReplyHint.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        postId,
        replyId,
        status,
        answer: "The circle settled on keeping the activation metric.",
        citations: CITATIONS,
        promptVersion: "search-answer-3",
        modelId: "openai/gpt-5.6-luna",
      },
    });
  });

const seedPrivateReply = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: emptyParagraphContent,
    },
  });
});

const replyHint = (postId: string, replyId: string) =>
  runZQL(postQueries.replyHint.fn({ args: { postId, replyId }, ctx }));

describe("posts.replyHint", () => {
  it.effect(
    "returns the hint a circle member's reply carries and nothing for a private or unknown reply",
    () =>
      Effect.gen(function* () {
        const hint = yield* seedHint({
          postId: DECISION_DEMO_POST_ID,
          replyId: DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
        });
        yield* seedHint({
          postId: DECISION_DEMO_POST_ID,
          replyId: DECISION_DEMO_PUSHBACK_REPLY_ID,
        });
        const privateReply = yield* seedPrivateReply;
        yield* seedHint({
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          replyId: privateReply.id,
        });

        expect(
          yield* replyHint(DECISION_DEMO_POST_ID, DECISION_DEMO_LET_IT_RIDE_REPLY_ID),
        ).toMatchObject({
          id: hint.id,
          postId: DECISION_DEMO_POST_ID,
          replyId: DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
          status: "answered",
          answer: "The circle settled on keeping the activation metric.",
          citations: CITATIONS,
          promptVersion: "search-answer-3",
          modelId: "openai/gpt-5.6-luna",
        });
        expect(
          yield* replyHint(FABIA_ONLY_MENTION_VISUAL_POST_ID, privateReply.id),
        ).toBeUndefined();
        expect(yield* replyHint(DECISION_DEMO_POST_ID, "missing-reply")).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps a hint out of the read until it is answered", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const unanswered = yield* seedHint({
        postId: DECISION_DEMO_POST_ID,
        replyId: DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
        status: "failed",
      });

      expect(
        yield* replyHint(DECISION_DEMO_POST_ID, DECISION_DEMO_LET_IT_RIDE_REPLY_ID),
      ).toBeUndefined();

      yield* db.postReplyHint.update({
        where: { id: unanswered.id },
        data: { status: "answered" },
      });

      expect(
        yield* replyHint(DECISION_DEMO_POST_ID, DECISION_DEMO_LET_IT_RIDE_REPLY_ID),
      ).toMatchObject({ id: unanswered.id, status: "answered" });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
