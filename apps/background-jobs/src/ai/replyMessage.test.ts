import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  ModelProvider,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { pendingTurnRows } from "@reintersect/database/agentTranscript";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
  toPrismaSegmentCreate,
} from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Order, TestClock } from "effect";
import { makeTranscriptWriter } from "#ai/transcript/index";
import { insertAssistantPlaceholder } from "./persistAssistantResponse";
import { prepareReplyMessage } from "./replyMessage";

const CHAT_ID = "reply-message-conversation";
const PAYLOAD_ID = "reply-message-payload";
const CONTINUED_ID = "reply-message-continued";
const STARTED_AT = Date.UTC(2026, 8, 30, 9);

const userMessage = {
  id: "reply-message-user",
  role: "user",
  parts: [{ type: "text", text: "Publish the report." }],
} as AgentUIMessage;

const assistantMessage = {
  id: CONTINUED_ID,
  role: "assistant",
  parts: [
    { type: "step-start", startedAt: STARTED_AT },
    { type: "text", text: "Which format?", state: "done" },
  ],
  metadata: { timing: { startedAt: STARTED_AT, steps: [] } },
} as AgentUIMessage;

const turn = {
  chatId: CHAT_ID,
  memberId: BRUNO_MEMBER_ID,
  modelProvider: ModelProvider.OpenAICodex,
  modelId: "gpt-5",
};

const plain = <Value>(value: Value): Value => JSON.parse(JSON.stringify(value));

const createConversation = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversation.create({
    data: { id: CHAT_ID, memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID },
  }),
);

const storedReply = (messageId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
      where: { id: messageId },
      include: {
        ...assistantTranscriptInclude,
        event: { select: { id: true, sortPath: true, parentId: true } },
      },
    }),
  );

const storedPendingRows = (messageId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const reply = yield* storedReply(messageId);
    const segments = yield* db.memberAgentConversationAssistantSegment.findMany({
      where: { assistantMessageId: messageId },
      orderBy: { anchor: "asc" },
      omit: { createdAt: true, updatedAt: true },
    });
    const children = yield* db.memberAgentConversationEvent.findMany({
      where: { parentId: reply.event?.id },
      orderBy: { sortPath: "asc" },
      select: {
        id: true,
        conversationId: true,
        parentId: true,
        sortPath: true,
        assistantSegmentId: true,
      },
    });
    return { reply, segments, children };
  });

const expectPendingRows = (messageId: string, startedAt: number) =>
  Effect.gen(function* () {
    const { reply, segments, children } = yield* storedPendingRows(messageId);
    const parentEvent = { id: reply.event?.id ?? "", sortPath: reply.event?.sortPath ?? "" };
    const expected = plain(
      pendingTurnRows({ conversationId: CHAT_ID, parentEvent, messageId, startedAt }),
    );

    expect(reply.event?.parentId).toBeNull();
    expect(reply.message).toStrictEqual({
      id: messageId,
      role: "assistant",
      metadata: { timing: { startedAt, steps: [] } },
      parts: [],
    });
    expect(reply).toMatchObject({ ...expected.message, completedAt: null });
    expect(segments).toEqual(
      Array.sort(
        expected.segments,
        Order.mapInput(Order.number, ({ anchor }: { anchor: number }) => anchor),
      ),
    );
    expect(segments[0]?.summary).toMatchObject({ startedAt });
    expect(children).toEqual(
      Array.sort(
        expected.events,
        Order.mapInput(Order.string, ({ sortPath }: { sortPath: string }) => sortPath),
      ),
    );
  });

describe("prepareReplyMessage", () => {
  it.effect(
    "continues the trailing assistant message and leaves it sealed until a step lands",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* createConversation;
        yield* insertAssistantPlaceholder({
          ...turn,
          assistantMessageId: CONTINUED_ID,
          startedAt: STARTED_AT,
          triggeredById: BRUNO_MEMBER_ID,
        });

        const writer = yield* makeTranscriptWriter({
          conversationId: CHAT_ID,
          streamId: "earlier",
        });

        yield* writer.seal(assistantMessage);

        expect((yield* storedReply(CONTINUED_ID)).completedAt).toBeInstanceOf(Date);

        const reply = yield* prepareReplyMessage({
          ...turn,
          uiMessages: [userMessage, assistantMessage],
          assistantMessageId: PAYLOAD_ID,
        });

        expect(reply).toStrictEqual({
          replyMessageId: CONTINUED_ID,
          startedAt: STARTED_AT,
          seedMessage: assistantMessage,
          seed: { messageId: CONTINUED_ID, parts: assistantMessage.parts },
        });

        const continued = yield* storedReply(CONTINUED_ID);

        expect(continued.completedAt).toBeInstanceOf(Date);
        expect((yield* assembleAssistantMessageRow(continued)).parts).toStrictEqual(
          assistantMessage.parts,
        );

        const stream = yield* makeTranscriptWriter({ conversationId: CHAT_ID, streamId: "next" });

        yield* stream.reopen(CONTINUED_ID);
        yield* stream.step(assistantMessage);

        expect((yield* storedReply(CONTINUED_ID)).completedAt).toBeNull();
        expect(
          yield* db.memberAgentConversationAssistantMessage.findUnique({
            where: { id: PAYLOAD_ID },
          }),
        ).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("opens a pending placeholder for the payload id after a user turn", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* createConversation;

      const reply = yield* prepareReplyMessage({
        ...turn,
        uiMessages: [userMessage],
        assistantMessageId: PAYLOAD_ID,
        startedAt: STARTED_AT,
      });

      expect(reply).toStrictEqual({
        replyMessageId: PAYLOAD_ID,
        startedAt: STARTED_AT,
        seedMessage: undefined,
        seed: undefined,
      });
      yield* expectPendingRows(PAYLOAD_ID, STARTED_AT);
      expect(yield* storedReply(PAYLOAD_ID)).toMatchObject({
        triggeredById: BRUNO_MEMBER_ID,
        modelProvider: ModelProvider.OpenAICodex,
        modelId: "gpt-5",
      });

      const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: CHAT_ID },
      });

      expect(conversation).toMatchObject({ eventCount: 1, messageCount: 1 });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps the placeholder the send already wrote", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const eventId = createUlid(STARTED_AT);
      const parentEvent = { id: eventId, sortPath: eventId };
      const pending = pendingTurnRows({
        conversationId: CHAT_ID,
        parentEvent,
        messageId: PAYLOAD_ID,
        startedAt: STARTED_AT,
      });

      yield* createConversation;
      yield* db.memberAgentConversationAssistantMessage.create({
        data: {
          id: PAYLOAD_ID,
          conversationId: CHAT_ID,
          triggeredById: BRUNO_MEMBER_ID,
          message: {
            id: PAYLOAD_ID,
            role: "assistant",
            metadata: { timing: { startedAt: STARTED_AT, steps: [] } },
            parts: [],
          },
          ...pending.message,
        },
      });
      yield* db.memberAgentConversationEvent.create({
        data: { ...parentEvent, conversationId: CHAT_ID, assistantMessageId: PAYLOAD_ID },
      });
      yield* db.memberAgentConversationAssistantSegment.createMany({
        data: Array.map(pending.segments, toPrismaSegmentCreate),
      });
      yield* db.memberAgentConversationEvent.createMany({ data: pending.events });

      yield* prepareReplyMessage({
        ...turn,
        uiMessages: [userMessage],
        assistantMessageId: PAYLOAD_ID,
        startedAt: STARTED_AT + 500,
      });

      const { reply } = yield* storedPendingRows(PAYLOAD_ID);

      expect(reply.event?.id).toBe(eventId);
      yield* expectPendingRows(PAYLOAD_ID, STARTED_AT);
      expect(
        yield* db.memberAgentConversationEvent.count({ where: { conversationId: CHAT_ID } }),
      ).toBe(1 + pending.events.length);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("mints a reply id and stamps the clock when the payload carries neither", () =>
    Effect.gen(function* () {
      yield* createConversation;
      yield* TestClock.setTime(STARTED_AT);

      const reply = yield* prepareReplyMessage({ ...turn, uiMessages: [userMessage] });

      expect(reply.seedMessage).toBeUndefined();
      expect(reply.seed).toBeUndefined();
      expect(reply.startedAt).toBe(STARTED_AT);
      expect(reply.replyMessageId).toMatch(/^[a-z0-9]{24}$/);
      yield* expectPendingRows(reply.replyMessageId, STARTED_AT);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
