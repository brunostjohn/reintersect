import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { pairFromMembers } from "#dmExtras/pair";
import { DM_AGENT_REPLIED_NOTIFICATION } from "#notifications/dmAgentReplied";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import { postDmAgentReply } from "./post.ts";

const TestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), NotificationsTestLayer);

describe("postDmAgentReply", () => {
  it.effect(
    "answers the message that asked with an inline reply to it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        const asked = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: textDocument("what did we agree on for the launch?"),
          },
          select: { id: true },
        });
        const turn = { id: createId(), agentMessageId: createId() };

        yield* postDmAgentReply({
          pair: pairFromMembers(BRUNO_MEMBER_ID, FABIA_MEMBER_ID, REINTERSECT_ORG_ID),
          turn,
          mentioner: { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID },
          partnerId: FABIA_MEMBER_ID,
          sourceMessageId: asked.id,
          content: textDocument("You agreed to ship on Friday."),
        });

        const answer = yield* db.memberChatMessage.findUniqueOrThrow({
          where: { id: turn.agentMessageId },
          select: { kind: true, replyToMessageId: true },
        });

        expect(answer).toStrictEqual({ kind: "agent", replyToMessageId: asked.id });
        expect(yield* notifications.getScheduledNotifications).toMatchObject([
          { id: DM_AGENT_REPLIED_NOTIFICATION, payload: { messageId: turn.agentMessageId } },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );
});
