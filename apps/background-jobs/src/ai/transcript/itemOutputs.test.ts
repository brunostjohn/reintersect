import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  TOOL_OUTPUT_INLINE_MAX_BYTES,
  transcriptRows,
} from "@reintersect/database/agentTranscript";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
  toPrismaSegmentCreate,
} from "@reintersect/database/agentTranscript/prisma";
import { deterministicUlid } from "@reintersect/database/ulid";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { loadAssistantTranscriptRows } from "./storedRows";
import { makeTranscriptWriter } from "./writer";

const CONVERSATION_ID = "transcript-output-chat";

const STREAM_ID = "transcript-output-stream";

const REPLY_ID = "transcript-output-reply";

const parentEventOf = (messageId: string) => {
  const id = deterministicUlid(Date.UTC(2026, 0, 1), messageId);

  return { id, sortPath: id };
};

const parts = (...values: unknown[]) => values as AgentUIMessage["parts"];

const reply = (messageParts: AgentUIMessage["parts"]) =>
  ({ id: REPLY_ID, role: "assistant", parts: messageParts }) as AgentUIMessage;

const plain = <Value>(value: Value): Value => JSON.parse(JSON.stringify(value));

const itemIdAt = (partIndex: number) => `${REPLY_ID}:${partIndex}`;

const writerOptions = { conversationId: CONVERSATION_ID, streamId: STREAM_ID };

const EXECUTE_INPUT = { tools: [{ tool_slug: "LINEAR_LIST_ISSUES", arguments: { limit: 2 } }] };

const EXECUTE_OUTPUT = {
  successful: true,
  error: null,
  data: {
    results: [
      {
        tool_slug: "LINEAR_LIST_ISSUES",
        index: 0,
        error: null,
        response: { successful: true, data: { issues: [{ id: "REI-1" }, { id: "REI-2" }] } },
      },
    ],
    total_count: 1,
    success_count: 1,
    error_count: 0,
  },
};

const EXECUTE_CALL = {
  type: "tool-ExecuteConnectorTools",
  toolCallId: "execute-1",
  input: EXECUTE_INPUT,
};

const EXECUTING = parts(
  { type: "step-start", startedAt: 1000 },
  { ...EXECUTE_CALL, state: "input-available" },
);

const EXECUTED = parts(
  { type: "step-start", startedAt: 1000 },
  { ...EXECUTE_CALL, state: "output-available", output: EXECUTE_OUTPUT },
  { type: "step-start", startedAt: 2000 },
  { type: "text", state: "done", text: "Two issues are open." },
);

const BUILD_LOG = { stdout: "x".repeat(TOOL_OUTPUT_INLINE_MAX_BYTES), exitCode: 0 };

const READ_LOG = parts(
  { type: "step-start", startedAt: 1000 },
  {
    type: "tool-bash",
    toolCallId: "bash-1",
    state: "output-available",
    providerExecuted: true,
    input: { command: "cat build.log" },
    output: BUILD_LOG,
  },
  { type: "text", state: "done", text: "The build log is long." },
);

const createReply = Effect.gen(function* () {
  const db = yield* PrismaService;

  const parentEvent = parentEventOf(REPLY_ID);

  yield* db.memberAgentConversation.create({
    data: { id: CONVERSATION_ID, memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: REPLY_ID,
      conversationId: CONVERSATION_ID,
      message: { id: REPLY_ID, role: "assistant", parts: [] },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: parentEvent.id,
      conversationId: CONVERSATION_ID,
      sortPath: parentEvent.sortPath,
      assistantMessageId: REPLY_ID,
    },
  });
});

const storeInlineRows = Effect.fn("test.storeInlineRows")(function* (message: AgentUIMessage) {
  const db = yield* PrismaService;

  const rows = transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: parentEventOf(message.id),
    message,
    settled: false,
  });

  yield* db.memberAgentConversationAssistantSegment.createMany({
    data: Array.map(rows.segments, toPrismaSegmentCreate),
  });
  yield* db.memberAgentConversationEvent.createMany({ data: rows.events });
  yield* db.memberAgentConversationAssistantItem.createMany({ data: rows.items });
  yield* db.memberAgentConversationAssistantItemDetail.createMany({ data: rows.details });
});

const storedDetailPart = Effect.fn("test.storedDetailPart")(function* (partIndex: number) {
  const db = yield* PrismaService;

  const detail = yield* db.memberAgentConversationAssistantItemDetail.findUniqueOrThrow({
    where: { itemId: itemIdAt(partIndex) },
  });

  return detail.part;
});

const storedOutputs = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversationAssistantItemOutput.findMany({
    where: { conversationId: CONVERSATION_ID },
    select: { itemId: true, output: true },
  }),
);

const replayedParts = Effect.gen(function* () {
  const db = yield* PrismaService;

  const events = yield* db.memberAgentConversationEvent.findMany({
    where: { conversationId: CONVERSATION_ID, parentId: null },
    include: { assistantMessage: { include: assistantTranscriptInclude } },
  });
  const [event] = events;
  const message = yield* assembleAssistantMessageRow(
    yield* Effect.fromNullable(event?.assistantMessage),
  );

  return message.parts;
});

const spyOnDetailWrites = (db: PrismaService, calls: string[]) => {
  const record = (operation: string) =>
    Effect.sync(() => {
      calls.push(operation);
    });
  const details = db.memberAgentConversationAssistantItemDetail;
  const outputs = db.memberAgentConversationAssistantItemOutput;
  const detailCreateMany: typeof details.createMany = (args) =>
    record("detail.createMany").pipe(Effect.zipRight(details.createMany(args)));
  const detailUpdate: typeof details.update = (args) =>
    record("detail.update").pipe(Effect.zipRight(details.update(args)));
  const outputCreateMany: typeof outputs.createMany = (args) =>
    record("output.createMany").pipe(Effect.zipRight(outputs.createMany(args)));
  const outputUpsert: typeof outputs.upsert = (args) =>
    record("output.upsert").pipe(Effect.zipRight(outputs.upsert(args)));

  return {
    ...db,
    memberAgentConversationAssistantItemDetail: {
      ...details,
      createMany: detailCreateMany,
      update: detailUpdate,
    },
    memberAgentConversationAssistantItemOutput: {
      ...outputs,
      createMany: outputCreateMany,
      upsert: outputUpsert,
    },
  };
};

describe("stored tool outputs", () => {
  it.effect("stores a connector call's full output apart from its synced detail", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const calls: string[] = [];

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.step(reply(EXECUTING));
      yield* writer
        .step(reply(EXECUTED))
        .pipe(Effect.provideService(PrismaService, spyOnDetailWrites(db, calls)));

      expect(calls).toStrictEqual(["detail.createMany", "detail.update", "output.upsert"]);
      expect(yield* storedDetailPart(1)).toStrictEqual({
        ...EXECUTE_CALL,
        state: "output-available",
        output: {
          successful: true,
          data: {
            results: [
              {
                index: 0,
                tool_slug: "LINEAR_LIST_ISSUES",
                successful: true,
                itemCount: 2,
                preview: JSON.stringify(EXECUTE_OUTPUT.data.results[0]?.response.data),
              },
            ],
            total_count: 1,
            success_count: 1,
            error_count: 0,
          },
          outputStored: true,
          bytes: JSON.stringify(EXECUTE_OUTPUT).length,
        },
      });
      expect(yield* storedOutputs).toStrictEqual([{ itemId: itemIdAt(1), output: EXECUTE_OUTPUT }]);
      expect(yield* replayedParts).toStrictEqual(plain(EXECUTED));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("writes a call that arrives settled with its output in the same write", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const calls: string[] = [];

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer
        .seal(reply(EXECUTED))
        .pipe(Effect.provideService(PrismaService, spyOnDetailWrites(db, calls)));

      const loaded = yield* loadAssistantTranscriptRows({
        conversationId: CONVERSATION_ID,
        messageId: REPLY_ID,
      });

      expect(calls).toStrictEqual(["detail.createMany", "output.createMany"]);
      expect(yield* storedOutputs).toStrictEqual([{ itemId: itemIdAt(1), output: EXECUTE_OUTPUT }]);
      expect(loaded.message.parts).toStrictEqual(plain(EXECUTED));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("diffs a continued reply against its stored outputs without rewriting them", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const calls: string[] = [];

      yield* createReply;

      const first = yield* makeTranscriptWriter(writerOptions);

      yield* first.step(reply(EXECUTED));

      const second = yield* makeTranscriptWriter(writerOptions);

      yield* second
        .step(reply(EXECUTED))
        .pipe(Effect.provideService(PrismaService, spyOnDetailWrites(db, calls)));

      expect(calls).toStrictEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("stores an oversize tool output and replays it whole", () =>
    Effect.gen(function* () {
      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.seal(reply(READ_LOG));

      const detail = yield* storedDetailPart(1);

      expect(detail).toMatchObject({
        type: "tool-bash",
        output: { outputStored: true, bytes: JSON.stringify(BUILD_LOG).length },
      });
      expect(JSON.stringify(detail).length).toBeLessThan(4096);
      expect(yield* storedOutputs).toStrictEqual([{ itemId: itemIdAt(1), output: BUILD_LOG }]);
      expect(yield* replayedParts).toStrictEqual(plain(READ_LOG));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("replays an old row that keeps its full output inline", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const calls: string[] = [];

      yield* createReply;
      yield* storeInlineRows(reply(EXECUTED));

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer
        .step(reply(EXECUTED))
        .pipe(Effect.provideService(PrismaService, spyOnDetailWrites(db, calls)));

      expect(calls).toStrictEqual([]);
      expect(yield* storedDetailPart(1)).toStrictEqual(plain(EXECUTED[1]));
      expect(yield* storedOutputs).toStrictEqual([]);
      expect(yield* replayedParts).toStrictEqual(plain(EXECUTED));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
