import type { TranscriptRowsOptions } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaClientService,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  insertTranscriptRows,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { createUlid, decodeUlidTime } from "@reintersect/database/ulid";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, TestClock } from "effect";
import { appendConversationSystemEvent } from "./conversationSystemEvents";

const CONVERSATION_ID = "system-events-chat";

const REPLY_ID = "system-events-reply";

const NOW = Date.UTC(2026, 8, 30, 12);

const REPLY_SORT_PATH = createUlid(NOW + 60_000);

const seedReply = Effect.gen(function* () {
  const db = yield* PrismaService;
  const client = yield* PrismaClientService;

  const message = {
    id: REPLY_ID,
    parts: [
      { type: "step-start" },
      { type: "reasoning", state: "done", text: "**Planning**" },
      { type: "text", state: "done", text: "Done." },
    ],
  } satisfies TranscriptRowsOptions["message"];
  const parentEvent = { id: REPLY_SORT_PATH, sortPath: REPLY_SORT_PATH };
  const rows = transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent,
    message,
    settled: true,
  });

  yield* db.memberAgentConversation.create({
    data: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      state: { create: { eventCount: 1 } },
    },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: REPLY_ID,
      conversationId: CONVERSATION_ID,
      ...transcriptMessageData({ message, rows, seededAt: new Date(NOW) }),
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { ...parentEvent, conversationId: CONVERSATION_ID, assistantMessageId: REPLY_ID },
  });
  yield* Effect.promise(() => insertTranscriptRows({ tx: client, rows: [rows] }));

  return Array.map(rows.events, ({ sortPath }) => sortPath);
});

describe("appendConversationSystemEvent", () => {
  it.effect("orders the event after the latest turn and its transcript children", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);

      const childSortPaths = yield* seedReply;

      yield* appendConversationSystemEvent({
        conversationId: CONVERSATION_ID,
        kind: "coding-personal-environment-revoked",
        data: { summary: "Personal environment variables are no longer injected here." },
      });

      const [reply, appended, ...rest] = yield* db.memberAgentConversationEvent.findMany({
        where: { conversationId: CONVERSATION_ID, parentId: null },
        orderBy: { sortPath: "asc" },
      });
      const { eventCount } = yield* db.memberAgentConversationState.findUniqueOrThrow({
        where: { id: CONVERSATION_ID },
        select: { eventCount: true },
      });

      expect(rest).toStrictEqual([]);
      expect(reply.assistantMessageId).toBe(REPLY_ID);
      expect(appended.systemEventId).toStrictEqual(expect.any(String));
      expect(Array.every(childSortPaths, (sortPath) => sortPath < appended.sortPath)).toBe(true);
      expect(decodeUlidTime(appended.sortPath)).toBe(decodeUlidTime(REPLY_SORT_PATH) + 1);
      expect(eventCount).toBe(2);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
