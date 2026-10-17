import type { InferUIMessageChunk } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  ModelProvider,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
} from "@reintersect/database/agentTranscript/prisma";
import { AiObservabilityTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { readUIMessageStream } from "ai";
import { Array, Chunk, Clock, Effect, Exit, Layer, Option, Ref, Stream } from "effect";
import { makeTranscriptWriter } from "#ai/transcript/index";
import { settleContinuedTail } from "./continuedReply";
import {
  insertAssistantPlaceholder,
  persistAssistantResponse,
  persistAssistantSegment,
} from "./persistAssistantResponse";
import { prepareReplyMessage } from "./replyMessage";
import { type SteerBoundarySignal, splitSteerSegments } from "./splitSteerSegments";

const CHAT_ID = "persist-response-budget";
const STREAM_ID = "persist-response-stream";
const REPLY_ID = "persist-response-message";
const NEXT_SEGMENT_ID = "persist-response-next-segment";
const STARTED_AT = Date.UTC(2026, 8, 30, 12);
const BOUNDARY_AT = STARTED_AT + 2000;

const responseMessage = {
  id: REPLY_ID,
  role: "assistant",
  parts: [
    { type: "step-start", startedAt: STARTED_AT },
    { type: "text", text: "Saved reply.", state: "done" },
  ],
  metadata: {
    timing: {
      startedAt: STARTED_AT,
      steps: [{ startedAt: STARTED_AT, finishedAt: STARTED_AT + 1000 }],
    },
  },
} as AgentUIMessage;

const nextSegmentMessage = {
  id: NEXT_SEGMENT_ID,
  role: "assistant",
  parts: [
    { type: "step-start", startedAt: BOUNDARY_AT },
    { type: "text", text: "After the steer.", state: "done" },
  ],
} as AgentUIMessage;

const interruptedReply = {
  id: REPLY_ID,
  role: "assistant",
  parts: [
    { type: "step-start", startedAt: STARTED_AT },
    {
      type: "tool-SearchConnectorTools",
      toolCallId: "search-1",
      state: "input-available",
      input: { query: "linear" },
    },
    { type: "reasoning", text: "Still thinking", state: "done" },
  ],
  metadata: { timing: { startedAt: STARTED_AT, steps: [] } },
} as AgentUIMessage;

type UIChunk = InferUIMessageChunk<AgentUIMessage>;

const textChunks = (partId: string, text: string) =>
  [
    { type: "text-start", id: partId },
    { type: "text-delta", id: partId, delta: text },
    { type: "text-end", id: partId },
  ] as UIChunk[];

const SPLIT_BEFORE = [
  { type: "start", messageId: REPLY_ID },
  { type: "start-step" },
  ...textChunks("before", "Before the steer."),
  { type: "finish-step" },
] as UIChunk[];

const SPLIT_AFTER = [
  { type: "start-step" },
  ...textChunks("after", "After the failed split."),
  { type: "finish-step" },
  { type: "finish" },
] as UIChunk[];

const foldChunks = (chunks: ReadonlyArray<UIChunk>) =>
  Stream.fromAsyncIterable(
    readUIMessageStream<AgentUIMessage>({
      stream: new ReadableStream<UIChunk>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        },
      }),
    }),
    (error) => error,
  ).pipe(Stream.runLast, Effect.map(Option.getOrThrow));

const createConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: CHAT_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      state: { create: { ongoingStreamId: STREAM_ID } },
    },
  });
  yield* insertAssistantPlaceholder({
    chatId: CHAT_ID,
    assistantMessageId: REPLY_ID,
    startedAt: STARTED_AT,
    triggeredById: BRUNO_MEMBER_ID,
    modelProvider: ModelProvider.AnthropicClaudeCode,
    modelId: "claude",
  });
});

const persistResponse = Effect.gen(function* () {
  const writer = yield* makeTranscriptWriter({ conversationId: CHAT_ID, streamId: STREAM_ID });

  yield* persistAssistantResponse({
    chatId: CHAT_ID,
    streamId: STREAM_ID,
    memberId: BRUNO_MEMBER_ID,
    responseMessage,
    writer,
  });
});

const storedReply = (messageId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
      where: { id: messageId },
      include: assistantTranscriptInclude,
    }),
  );

const storedChat = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversation.findUniqueOrThrow({
    where: { id: CHAT_ID },
    include: { state: true },
  }),
);

const topLevelEvents = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversationEvent.findMany({
    where: { conversationId: CHAT_ID, parentId: null },
    orderBy: { sortPath: "asc" },
    select: { assistantMessageId: true },
  }),
);

const expectSealedReply = Effect.gen(function* () {
  const reply = yield* storedReply(REPLY_ID);

  expect(reply.message).toMatchObject({
    id: REPLY_ID,
    role: "assistant",
    parts: [],
    metadata: { traceId: STREAM_ID, timing: { startedAt: STARTED_AT } },
  });
  expect(reply.completedAt).toBeInstanceOf(Date);
  expect(reply).toMatchObject({ schemaVersion: 2, persistedSteps: 1, persistedParts: 2 });
  expect(Array.map(reply.segments, ({ kind }) => kind)).toStrictEqual(["chain", "text", "footer"]);
  expect((yield* assembleAssistantMessageRow(reply)).parts).toStrictEqual(responseMessage.parts);
});

describe("assistant response persistence transaction", () => {
  it.live(
    "commits the lifecycle when the bookkeeping takes longer than five seconds",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* createConversation;

        const delayedUpdate: typeof db.memberAgentConversation.update = (args) =>
          db.memberAgentConversation.update(args).pipe(Effect.zipLeft(Effect.sleep("6 seconds")));
        const delayedDb = {
          ...db,
          memberAgentConversation: { ...db.memberAgentConversation, update: delayedUpdate },
        };

        yield* persistResponse.pipe(Effect.provideService(PrismaService, delayedDb));
        yield* expectSealedReply;

        const chat = yield* storedChat;

        expect(chat.state).toMatchObject({
          ongoingStreamId: null,
          hasError: false,
          messageCount: 1,
          eventCount: 1,
        });
        expect(chat.lastRespondedById).toBe(BRUNO_MEMBER_ID);
        expect(chat.lastMessageAt.getTime()).toBe(chat.lastRespondedAt?.getTime());

        yield* persistResponse;

        expect(yield* topLevelEvents).toStrictEqual([{ assistantMessageId: REPLY_ID }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect("does not clear a newer stream when replaying a completed response", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* createConversation;
      yield* db.memberAgentConversationState.update({
        where: { id: CHAT_ID },
        data: { ongoingStreamId: "newer-stream" },
      });

      const respondedAt = yield* Clock.currentTimeMillis;

      yield* persistResponse;

      const chat = yield* storedChat;

      expect(chat.state).toMatchObject({ ongoingStreamId: "newer-stream", messageCount: 1 });
      expect(chat.lastRespondedById).toBeNull();
      expect(chat.lastMessageAt.getTime()).toBe(respondedAt);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps the sealed reply and rolls back the lifecycle if the counter update fails", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* createConversation;

      const before = yield* storedChat;
      const failedDb = {
        ...db,
        $executeRaw: () => Effect.dieMessage("simulated counter update failure"),
      };
      const result = yield* persistResponse.pipe(
        Effect.provideService(PrismaService, failedDb),
        Effect.exit,
      );

      expect(Exit.isFailure(result)).toBe(true);

      yield* expectSealedReply;

      expect(yield* topLevelEvents).toStrictEqual([{ assistantMessageId: REPLY_ID }]);

      const chat = yield* storedChat;

      expect(chat.state?.ongoingStreamId).toBe(STREAM_ID);
      expect(chat.lastRespondedById).toBeNull();
      expect(chat.lastMessageAt).toStrictEqual(before.lastMessageAt);
      expect(chat.updatedAt).toStrictEqual(before.updatedAt);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("assistant segment persistence", () => {
  it.effect("seals the segment, opens the next one with pending rows, then writes its steps", () =>
    Effect.gen(function* () {
      yield* createConversation;

      const before = yield* storedChat;
      const writer = yield* makeTranscriptWriter({ conversationId: CHAT_ID, streamId: STREAM_ID });

      yield* persistAssistantSegment({
        chatId: CHAT_ID,
        segmentMessage: responseMessage,
        boundaryNow: BOUNDARY_AT,
        nextSegment: {
          id: NEXT_SEGMENT_ID,
          startedAt: BOUNDARY_AT,
          triggeredById: BRUNO_MEMBER_ID,
        },
        modelProvider: ModelProvider.AnthropicClaudeCode,
        modelId: "claude",
        writer,
      });

      const sealed = yield* storedReply(REPLY_ID);
      const opened = yield* storedReply(NEXT_SEGMENT_ID);

      expect(sealed.completedAt).toBeInstanceOf(Date);
      expect((yield* assembleAssistantMessageRow(sealed)).parts).toStrictEqual(
        responseMessage.parts,
      );
      expect(opened.message).toStrictEqual({
        id: NEXT_SEGMENT_ID,
        role: "assistant",
        metadata: { timing: { startedAt: BOUNDARY_AT, steps: [] } },
        parts: [],
      });
      expect(opened).toMatchObject({
        completedAt: null,
        schemaVersion: 2,
        persistedSteps: 0,
        persistedParts: 0,
        triggeredById: BRUNO_MEMBER_ID,
      });
      expect(Array.map(opened.segments, ({ kind }) => kind)).toStrictEqual(["chain", "footer"]);
      expect(opened.segments[0]?.summary).toMatchObject({ startedAt: BOUNDARY_AT });
      expect(yield* topLevelEvents).toStrictEqual([
        { assistantMessageId: REPLY_ID },
        { assistantMessageId: NEXT_SEGMENT_ID },
      ]);

      const afterSplit = yield* storedChat;

      expect(afterSplit.state).toMatchObject({ eventCount: 2, messageCount: 2 });
      expect(afterSplit.lastMessageAt).toStrictEqual(before.lastMessageAt);
      expect(afterSplit.updatedAt).toStrictEqual(before.updatedAt);

      yield* writer.step(nextSegmentMessage);

      const stepped = yield* storedReply(NEXT_SEGMENT_ID);

      expect((yield* assembleAssistantMessageRow(stepped)).parts).toStrictEqual(
        nextSegmentMessage.parts,
      );
      expect(Array.map(stepped.segments, ({ kind }) => kind)).toStrictEqual([
        "chain",
        "text",
        "footer",
      ]);
      expect(stepped.completedAt).toBeNull();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("assistant reply continuation", () => {
  it.effect("reopens a sealed reply with its first step and rewrites it from its stored rows", () =>
    Effect.gen(function* () {
      yield* createConversation;

      const earlier = yield* makeTranscriptWriter({
        conversationId: CHAT_ID,
        streamId: "persist-response-earlier-stream",
      });

      yield* earlier.seal(interruptedReply);

      const history = yield* Array.last(settleContinuedTail([interruptedReply]));
      const reply = yield* prepareReplyMessage({
        chatId: CHAT_ID,
        memberId: BRUNO_MEMBER_ID,
        uiMessages: [history],
        modelProvider: ModelProvider.AnthropicClaudeCode,
        modelId: "claude",
      });

      expect(reply.replyMessageId).toBe(REPLY_ID);
      expect(reply.seed).toStrictEqual({ messageId: REPLY_ID, parts: history.parts });
      expect((yield* storedReply(REPLY_ID)).completedAt).toBeInstanceOf(Date);

      const continued = {
        ...history,
        parts: [
          ...history.parts,
          { type: "step-start", startedAt: BOUNDARY_AT },
          { type: "text", text: "Recovered.", state: "done" },
        ],
      } as AgentUIMessage;
      const writer = yield* makeTranscriptWriter({ conversationId: CHAT_ID, streamId: STREAM_ID });

      yield* writer.reopen(REPLY_ID);
      yield* writer.step(continued);

      const stepped = yield* storedReply(REPLY_ID);

      expect(stepped.completedAt).toBeNull();
      expect((yield* assembleAssistantMessageRow(stepped)).parts).toStrictEqual(continued.parts);

      yield* persistAssistantResponse({
        chatId: CHAT_ID,
        streamId: STREAM_ID,
        memberId: BRUNO_MEMBER_ID,
        responseMessage: continued,
        writer,
      });

      const sealed = yield* storedReply(REPLY_ID);

      expect(sealed.completedAt).toBeInstanceOf(Date);
      expect((yield* assembleAssistantMessageRow(sealed)).parts).toStrictEqual(continued.parts);
      expect(yield* topLevelEvents).toStrictEqual([{ assistantMessageId: REPLY_ID }]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps a continued reply sealed when the turn fails before its first step", () =>
    Effect.gen(function* () {
      yield* createConversation;

      const earlier = yield* makeTranscriptWriter({
        conversationId: CHAT_ID,
        streamId: "persist-response-earlier-stream",
      });

      yield* earlier.seal(responseMessage);

      const sealedAt = (yield* storedReply(REPLY_ID)).completedAt;
      const reply = yield* prepareReplyMessage({
        chatId: CHAT_ID,
        memberId: BRUNO_MEMBER_ID,
        uiMessages: [responseMessage],
        modelProvider: ModelProvider.AnthropicClaudeCode,
        modelId: "claude",
      });
      const writer = yield* makeTranscriptWriter({ conversationId: CHAT_ID, streamId: STREAM_ID });

      yield* writer.reopen(reply.replyMessageId);

      expect(reply.replyMessageId).toBe(REPLY_ID);
      expect(sealedAt).toBeInstanceOf(Date);
      expect((yield* storedReply(REPLY_ID)).completedAt).toStrictEqual(sealedAt);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("assistant segment split failure", () => {
  it.effect("keeps writing a sealed segment whose next placeholder could not be opened", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* createConversation;

      const writer = yield* makeTranscriptWriter({ conversationId: CHAT_ID, streamId: STREAM_ID });
      const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());
      const currentReplyMessageId = yield* Ref.make(REPLY_ID);

      const failingPlaceholder = {
        ...db,
        memberAgentConversationAssistantMessage: {
          ...db.memberAgentConversationAssistantMessage,
          upsert: () => Effect.dieMessage("simulated placeholder failure"),
        },
      };
      const chunks = Stream.concat(
        Stream.fromIterable(SPLIT_BEFORE),
        Stream.fromIterableEffect(
          Ref.set(
            boundary,
            Option.some<SteerBoundarySignal>({
              nextSegmentId: NEXT_SEGMENT_ID,
              startedAt: BOUNDARY_AT,
              triggeredById: BRUNO_MEMBER_ID,
              reason: "steer",
            }),
          ).pipe(Effect.as(SPLIT_AFTER)),
        ),
      );
      const output = yield* splitSteerSegments(chunks, {
        chatId: CHAT_ID,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        modelId: "claude",
        boundary,
        currentReplyMessageId,
        writer,
      }).pipe(Stream.runCollect, Effect.provideService(PrismaService, failingPlaceholder));
      const whole = yield* foldChunks(Chunk.toReadonlyArray(output));

      expect(yield* Ref.get(currentReplyMessageId)).toBe(REPLY_ID);
      expect((yield* storedReply(REPLY_ID)).completedAt).toBeInstanceOf(Date);
      expect(
        yield* db.memberAgentConversationAssistantMessage.findUnique({
          where: { id: NEXT_SEGMENT_ID },
        }),
      ).toBeNull();

      yield* writer.step(whole);

      const stepped = yield* storedReply(REPLY_ID);

      expect(stepped.completedAt).toBeNull();
      expect((yield* assembleAssistantMessageRow(stepped)).parts).toEqual(whole.parts);

      yield* persistAssistantResponse({
        chatId: CHAT_ID,
        streamId: STREAM_ID,
        memberId: BRUNO_MEMBER_ID,
        responseMessage: whole,
        writer,
      });

      const sealed = yield* storedReply(REPLY_ID);

      expect(sealed.completedAt).toBeInstanceOf(Date);
      expect((yield* assembleAssistantMessageRow(sealed)).parts).toEqual(whole.parts);
      expect(Array.map(sealed.segments, ({ kind }) => kind)).toStrictEqual([
        "chain",
        "text",
        "chain",
        "text",
        "footer",
      ]);
    }).pipe(
      Effect.provide(Layer.mergeAll(createAllDbsLayer({ seed: true }), AiObservabilityTestLayer)),
    ),
  );
});
