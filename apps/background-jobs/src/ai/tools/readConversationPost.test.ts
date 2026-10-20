import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { brunoContext, createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import {
  minute,
  seedCardConversation,
  seedChatMessage,
  seedToolCircle,
  TOOL_CIRCLE,
} from "./circleChatToolFixtures";
import { ReadConversationLive } from "./readConversation";

describe("ReadConversation on a conversation gathered from chat", () => {
  it.effect(
    "reads its messages with chat links and the messages they answer inline",
    () =>
      Effect.gen(function* () {
        yield* seedToolCircle;
        yield* seedCardConversation({
          id: "pricing",
          title: "Pricing page",
          lastMessageAt: minute(3),
        });
        yield* seedChatMessage({
          id: "asked",
          text: "Who can review the pricing copy?",
          at: minute(1),
          authorId: FABIA_MEMBER_ID,
        });
        yield* seedChatMessage({
          id: "answer",
          text: "I can take it",
          at: minute(2),
          postId: "pricing",
          replyToMessageId: "asked",
        });
        yield* seedChatMessage({
          id: "board-reply",
          text: "Copy is in the doc",
          at: minute(3),
          postId: "pricing",
          inStream: false,
        });

        const conversation = yield* ReadConversationLive({
          conversationId: "pricing",
          position: { kind: "start" },
        }).pipe(Effect.provideService(CurrentUser, brunoContext));

        expect(conversation).toMatchObject({ kind: "post", title: "Pricing page" });
        expect(conversation.messages).toMatchObject([
          {
            id: "answer",
            role: "person",
            authorName: expect.stringContaining("Bruno"),
            createdAt: minute(2),
            content: "I can take it",
            url: `${appUrl}/circles/${TOOL_CIRCLE.slug}#chat-answer`,
            replyTo: {
              messageId: "asked",
              authorName: expect.stringContaining("Fabia"),
              excerpt: "Who can review the pricing copy?",
            },
          },
          {
            id: "board-reply",
            role: "person",
            authorName: expect.stringContaining("Bruno"),
            createdAt: minute(3),
            content: "Copy is in the doc",
          },
        ]);
      }).pipe(
        Effect.provide([createAllDbsLayer({ seed: true }), MemorySchedulingNoop]),
        Effect.provideService(AnalyticsService, {
          forSubject: () => ({ capture: () => Effect.void }),
        } as never),
      ),
    { timeout: 60_000 },
  );
});
