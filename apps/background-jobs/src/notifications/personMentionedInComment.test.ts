import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { resolveCommentMentionRecipients } from "#notifications/personMentionedInComment";

const AGENT_REPLY_ID = "person-mentioned-agent-reply";
const MEMBER_REPLY_ID = "person-mentioned-member-reply";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedReplies = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: AGENT_REPLY_ID,
      authorId: CIRCLE_AGENT_ACTOR_ID,
      content: doc("Looping in Fabia on the rollout date."),
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      triggeredByMemberId: BRUNO_MEMBER_ID,
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: MEMBER_REPLY_ID,
      authorId: AUSTIN_MEMBER_ID,
      content: doc("Fabia, can you confirm?"),
      postId: ALL_HANDS_DISCUSSION_POST_ID,
    },
  });
});

describe("resolveCommentMentionRecipients", () => {
  it.effect(
    "never notifies the asker about the agent reply they asked for but notifies others",
    () =>
      Effect.gen(function* () {
        yield* seedReplies;

        const askerRecipients = yield* resolveCommentMentionRecipients({
          actorId: CIRCLE_AGENT_ACTOR_ID,
          commentId: AGENT_REPLY_ID,
          mentionedMemberId: BRUNO_MEMBER_ID,
        });
        const otherRecipients = yield* resolveCommentMentionRecipients({
          actorId: CIRCLE_AGENT_ACTOR_ID,
          commentId: AGENT_REPLY_ID,
          mentionedMemberId: FABIA_MEMBER_ID,
        });
        const memberReplyRecipients = yield* resolveCommentMentionRecipients({
          actorId: AUSTIN_MEMBER_ID,
          commentId: MEMBER_REPLY_ID,
          mentionedMemberId: FABIA_MEMBER_ID,
        });

        expect(askerRecipients).toEqual([]);
        expect(otherRecipients).toEqual([FABIA_MEMBER_ID]);
        expect(memberReplyRecipients).toEqual([FABIA_MEMBER_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
