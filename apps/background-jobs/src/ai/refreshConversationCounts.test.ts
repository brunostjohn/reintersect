import type { AgentSystemEventPayload } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  ModelProvider,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { refreshConversationCounts } from "./upsertChatAndGetMessages";

const CHAT_ID = "refresh-counts-conversation";
const SYSTEM_EVENT_ID = "refresh-counts-system-event";
const EPOCH = new Date(0);

const PENDING_SUMMARY = { status: "pending" } satisfies AgentSystemEventPayload;

describe("refreshConversationCounts", () => {
  it.effect(
    "recomputes both counters and counts only non-system events as messages",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.memberAgentConversation.create({
          data: {
            id: CHAT_ID,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "New Chat",
            modelProvider: ModelProvider.OpenAICodex,
            modelId: "gpt-5.5",
            eventCount: 99,
            messageCount: 99,
            updatedAt: EPOCH,
          },
        });
        yield* db.memberAgentConversationSystemEvent.create({
          data: {
            id: SYSTEM_EVENT_ID,
            conversationId: CHAT_ID,
            kind: "summary",
            data: PENDING_SUMMARY,
          },
        });
        yield* db.memberAgentConversationEvent.createMany({
          data: [
            {
              id: "refresh-counts-event-1",
              conversationId: CHAT_ID,
              sortPath: "refresh-counts-event-1",
              systemEventId: SYSTEM_EVENT_ID,
            },
            {
              id: "refresh-counts-event-2",
              conversationId: CHAT_ID,
              sortPath: "refresh-counts-event-2",
            },
            {
              id: "refresh-counts-event-3",
              conversationId: CHAT_ID,
              sortPath: "refresh-counts-event-3",
            },
          ],
        });

        yield* refreshConversationCounts(CHAT_ID);

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: CHAT_ID },
        });

        expect(conversation.eventCount).toBe(3);
        expect(conversation.messageCount).toBe(2);
        expect(conversation.updatedAt.getTime()).toBeGreaterThan(EPOCH.getTime());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
