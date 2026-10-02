import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaConnectionError,
  PrismaForeignKeyConstraintError,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  diffTranscriptRows,
  pendingTurnRows,
  transcriptChildId,
  transcriptRowFingerprints,
  transcriptRows,
} from "@reintersect/database/agentTranscript";
import { toPrismaSegmentCreate } from "@reintersect/database/agentTranscript/prisma";
import { Prisma } from "@reintersect/database/generatedClient";
import { deterministicUlid } from "@reintersect/database/ulid";
import { createAllDbsLayer } from "@reintersect/zero/test";
import {
  Array,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  Logger,
  LogLevel,
  Option,
  Order,
  Ref,
} from "effect";
import { loadAssistantTranscriptRows } from "./storedRows";
import { writeTranscriptDiff } from "./writeDiff";
import { makeTranscriptWriter } from "./writer";

const CONVERSATION_ID = "transcript-writer-chat";

const STREAM_ID = "transcript-writer-stream";

const REPLY_ID = "transcript-writer-reply";

interface WriteCall {
  readonly operation: string;
  readonly args: unknown;
}

const parentEventOf = (messageId: string) => {
  const id = deterministicUlid(Date.UTC(2026, 0, 1), messageId);

  return { id, sortPath: id };
};

const parts = (...values: unknown[]) => values as AgentUIMessage["parts"];

const reply = (messageParts: AgentUIMessage["parts"], metadata?: unknown) =>
  ({ id: REPLY_ID, role: "assistant", parts: messageParts, metadata }) as AgentUIMessage;

const plain = <Value>(value: Value): Value => JSON.parse(JSON.stringify(value));

const STEP_ONE = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "reasoning", state: "done", text: "**Planning**" },
  {
    type: "tool-SearchConnectorTools",
    state: "output-available",
    toolCallId: "search-1",
    input: { query: "linear" },
    output: { tools: [] },
  },
);

const STEP_TWO = parts(
  { type: "step-start", startedAt: 2000 },
  { type: "text", state: "done", text: "Found it." },
);

const FINISHED = {
  timing: {
    startedAt: 1000,
    finishedAt: 3000,
    steps: [
      { startedAt: 1000, finishedAt: 2000 },
      { startedAt: 2000, finishedAt: 3000 },
    ],
  },
};

const FIRST_STEP_TIMING = {
  timing: { startedAt: 1000, steps: [{ startedAt: 1000, finishedAt: 2000 }] },
};

const BOTH_STEPS_TIMING = {
  timing: { startedAt: 1000, steps: FINISHED.timing.steps },
};

const QUESTION = {
  type: "tool-multiChoice",
  state: "input-available",
  toolCallId: "choice-1",
  input: { questions: [] },
};

const ASKING = parts(
  { type: "step-start", startedAt: 1000 },
  QUESTION,
  { type: "step-start", startedAt: 2000 },
  { type: "reasoning", state: "done", text: "**Waiting**" },
);

const ANSWERED = parts(
  { type: "step-start", startedAt: 1000 },
  { ...QUESTION, state: "output-available", output: { answers: [] } },
  { type: "step-start", startedAt: 2000 },
  { type: "reasoning", state: "done", text: "**Waiting**" },
);

const DRAFTED = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "reasoning", state: "done", text: "**Planning**" },
  { type: "text", state: "done", text: "A first draft." },
  { type: "step-start", startedAt: 2000 },
  {
    type: "tool-SearchConnectorTools",
    state: "input-available",
    toolCallId: "search-2",
    input: {},
  },
);

const DANGLING = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "text", state: "done", text: "Checked the build." },
  { type: "step-start", startedAt: 2000 },
  { type: "tool-CheckCommand", state: "output-available", toolCallId: "check", output: {} },
);

const PICKED_UP = parts(
  { type: "step-start", startedAt: 3000 },
  { type: "reasoning", state: "done", text: "**Picking it back up**" },
);

const WRAPPED_UP = parts(
  { type: "step-start", startedAt: 3000 },
  { type: "reasoning", state: "done", text: "**Wrapping up**" },
  { type: "text", state: "done", text: "All done." },
);

const RECOVERY = { resumedFromStreamId: "transcript-writer-crashed-stream", at: 500 };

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

const rowsOf = (message: AgentUIMessage, settled: boolean) =>
  transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: parentEventOf(message.id),
    message,
    settled,
  });

const storeRows = Effect.fn("test.storeRows")(function* (
  message: AgentUIMessage,
  settled: boolean,
) {
  const db = yield* PrismaService;

  const rows = rowsOf(message, settled);

  yield* db.memberAgentConversationAssistantSegment.createMany({
    data: Array.map(rows.segments, toPrismaSegmentCreate),
  });
  yield* db.memberAgentConversationEvent.createMany({ data: rows.events });
  yield* db.memberAgentConversationAssistantItem.createMany({ data: rows.items });
  yield* db.memberAgentConversationAssistantItemDetail.createMany({ data: rows.details });
});

const bySortPath = Order.mapInput(Order.string, ({ sortPath }: { sortPath: string }) => sortPath);

const expectedRows = (message: AgentUIMessage, settled: boolean) => {
  const rows = plain(rowsOf(message, settled));

  return {
    segments: Array.sort(
      rows.segments,
      Order.mapInput(Order.number, ({ anchor }: { anchor: number }) => anchor),
    ),
    events: Array.sort(rows.events, bySortPath),
    items: rows.items,
    details: rows.details,
  };
};

const storedRows = Effect.gen(function* () {
  const db = yield* PrismaService;

  const segments = yield* db.memberAgentConversationAssistantSegment.findMany({
    where: { assistantMessageId: REPLY_ID },
    orderBy: { anchor: "asc" },
    omit: { createdAt: true, updatedAt: true },
  });
  const events = yield* db.memberAgentConversationEvent.findMany({
    where: { parentId: parentEventOf(REPLY_ID).id },
    select: {
      id: true,
      conversationId: true,
      parentId: true,
      sortPath: true,
      assistantSegmentId: true,
    },
  });
  const items = yield* db.memberAgentConversationAssistantItem.findMany({
    where: { assistantMessageId: REPLY_ID },
    orderBy: { partIndex: "asc" },
  });
  const details = yield* db.memberAgentConversationAssistantItemDetail.findMany({
    where: { item: { assistantMessageId: REPLY_ID } },
    orderBy: { item: { partIndex: "asc" } },
  });

  return { segments, events: Array.sort(events, bySortPath), items, details };
});

const storedMessage = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversationAssistantMessage.findUniqueOrThrow({ where: { id: REPLY_ID } }),
);

const spyOn = (db: PrismaService, calls: WriteCall[]) => {
  const record = (operation: string, args: unknown) =>
    Effect.sync(() => {
      calls.push({ operation, args });
    });
  const segments = db.memberAgentConversationAssistantSegment;
  const items = db.memberAgentConversationAssistantItem;
  const details = db.memberAgentConversationAssistantItemDetail;
  const segmentCreateMany: typeof segments.createMany = (args) =>
    record("segment.createMany", args).pipe(Effect.zipRight(segments.createMany(args)));
  const segmentUpdate: typeof segments.update = (args) =>
    record("segment.update", args).pipe(Effect.zipRight(segments.update(args)));
  const segmentDeleteMany: typeof segments.deleteMany = (args) =>
    record("segment.deleteMany", args).pipe(Effect.zipRight(segments.deleteMany(args)));
  const segmentFindMany: typeof segments.findMany = (args) =>
    record("segment.findMany", args).pipe(Effect.zipRight(segments.findMany(args)));
  const itemCreateMany: typeof items.createMany = (args) =>
    record("item.createMany", args).pipe(Effect.zipRight(items.createMany(args)));
  const itemUpdate: typeof items.update = (args) =>
    record("item.update", args).pipe(Effect.zipRight(items.update(args)));
  const itemDeleteMany: typeof items.deleteMany = (args) =>
    record("item.deleteMany", args).pipe(Effect.zipRight(items.deleteMany(args)));
  const detailCreateMany: typeof details.createMany = (args) =>
    record("detail.createMany", args).pipe(Effect.zipRight(details.createMany(args)));
  const detailUpdate: typeof details.update = (args) =>
    record("detail.update", args).pipe(Effect.zipRight(details.update(args)));

  return {
    ...db,
    memberAgentConversationAssistantSegment: {
      ...segments,
      createMany: segmentCreateMany,
      update: segmentUpdate,
      deleteMany: segmentDeleteMany,
      findMany: segmentFindMany,
    },
    memberAgentConversationAssistantItem: {
      ...items,
      createMany: itemCreateMany,
      update: itemUpdate,
      deleteMany: itemDeleteMany,
    },
    memberAgentConversationAssistantItemDetail: {
      ...details,
      createMany: detailCreateMany,
      update: detailUpdate,
    },
  };
};

const withItemCreateMany = (
  db: PrismaService,
  createMany: PrismaService["memberAgentConversationAssistantItem"]["createMany"],
) => ({
  ...db,
  memberAgentConversationAssistantItem: { ...db.memberAgentConversationAssistantItem, createMany },
});

const knownRequestError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError("simulated transcript failure", {
    code,
    clientVersion: "7",
  });

const CONNECTION_FAILURE = new PrismaConnectionError({
  cause: knownRequestError("P2024"),
  operation: "createMany",
  model: "MemberAgentConversationAssistantItem",
});

const FOREIGN_KEY_FAILURE = new PrismaForeignKeyConstraintError({
  cause: knownRequestError("P2003"),
  operation: "createMany",
  model: "MemberAgentConversationAssistantItem",
});

interface FailingItemWritesOptions {
  readonly db: PrismaService;
  readonly attempts: Ref.Ref<number>;
  readonly failure: PrismaConnectionError | PrismaForeignKeyConstraintError;
}

const failingItemWrites = ({ db, attempts, failure }: FailingItemWritesOptions) =>
  withItemCreateMany(db, () =>
    Ref.update(attempts, (count) => count + 1).pipe(Effect.zipRight(Effect.fail(failure))),
  );

const callsOf = (calls: ReadonlyArray<WriteCall>, operation: string) =>
  Array.filterMap(calls, (call) =>
    call.operation === operation ? Option.some(call.args) : Option.none(),
  );

const createdIds = (calls: ReadonlyArray<WriteCall>, operation: string) =>
  Array.map(callsOf(calls, operation), (args) =>
    Array.map(
      (args as { data: ReadonlyArray<{ id?: string; itemId?: string }> }).data,
      ({ id, itemId }) => id ?? itemId,
    ),
  );

const updatedIds = (calls: ReadonlyArray<WriteCall>, operation: string) =>
  Array.map(callsOf(calls, operation), (args) => {
    const { where } = args as { where: { id?: string; itemId?: string } };

    return where.id ?? where.itemId;
  });

const deletedIds = (calls: ReadonlyArray<WriteCall>, operation: string) =>
  Array.flatMap(callsOf(calls, operation), (args) =>
    Array.sort(
      (args as { where: { id: { in: ReadonlyArray<string> } } }).where.id.in,
      Order.string,
    ),
  );

const warningLogger = () => {
  const warnings: unknown[] = [];
  const layer = Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      if (LogLevel.greaterThanEqual(logLevel, LogLevel.Warning)) warnings.push(message);
    }),
  );

  return { warnings, layer };
};

const itemIdAt = (partIndex: number) => `${REPLY_ID}:${partIndex}`;

const segmentIdAt = (anchor: number) =>
  transcriptChildId({ parentId: parentEventOf(REPLY_ID).id, messageId: REPLY_ID, anchor });

const writerOptions = { conversationId: CONVERSATION_ID, streamId: STREAM_ID };

describe("makeTranscriptWriter", () => {
  it.effect("writes only the rows a growing message adds", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const calls: WriteCall[] = [];
      const spied = spyOn(db, calls);

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);
      const answered = reply([...STEP_ONE, ...STEP_TWO]);

      yield* writer.step(reply(STEP_ONE)).pipe(Effect.provideService(PrismaService, spied));
      yield* writer.step(answered).pipe(Effect.provideService(PrismaService, spied));

      expect(createdIds(calls, "item.createMany")).toStrictEqual([
        [itemIdAt(0), itemIdAt(1), itemIdAt(2)],
        [itemIdAt(3)],
      ]);
      expect(createdIds(calls, "detail.createMany")).toStrictEqual([
        [itemIdAt(0), itemIdAt(1), itemIdAt(2)],
        [itemIdAt(3)],
      ]);
      expect(updatedIds(calls, "item.update")).toStrictEqual([]);
      expect(updatedIds(calls, "detail.update")).toStrictEqual([]);
      expect(deletedIds(calls, "segment.deleteMany")).toStrictEqual([]);
      expect(deletedIds(calls, "item.deleteMany")).toStrictEqual([]);
      expect(yield* storedRows).toEqual(expectedRows(answered, false));
      expect(yield* storedMessage).toMatchObject({
        persistedSteps: 2,
        persistedParts: 5,
        schemaVersion: 2,
        completedAt: null,
        transcriptSummary: plain(rowsOf(answered, false).message.transcriptSummary),
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("rewrites only the rows a late client-tool output changes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const calls: WriteCall[] = [];
      const spied = spyOn(db, calls);

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.step(reply(ASKING)).pipe(Effect.provideService(PrismaService, spied));

      expect(yield* storedMessage).toMatchObject({
        transcriptSummary: { pendingClientTools: [{ toolCallId: "choice-1" }] },
      });

      const before = calls.length;

      yield* writer.step(reply(ANSWERED)).pipe(Effect.provideService(PrismaService, spied));

      const late = calls.slice(before);
      const expectedDiff = diffTranscriptRows({
        previous: transcriptRowFingerprints(rowsOf(reply(ASKING), false)),
        next: rowsOf(reply(ANSWERED), false),
      });

      expect(updatedIds(late, "item.update")).toStrictEqual([itemIdAt(1)]);
      expect(updatedIds(late, "detail.update")).toStrictEqual([itemIdAt(1)]);
      expect(updatedIds(late, "segment.update")).toStrictEqual(
        Array.map(expectedDiff.update.segments, ({ id }) => id),
      );
      expect(createdIds(late, "segment.createMany")).toStrictEqual([]);
      expect(createdIds(late, "item.createMany")).toStrictEqual([]);
      expect(createdIds(late, "detail.createMany")).toStrictEqual([]);
      expect(deletedIds(late, "segment.deleteMany")).toStrictEqual([]);
      expect(deletedIds(late, "item.deleteMany")).toStrictEqual([]);
      expect(yield* storedRows).toEqual(expectedRows(reply(ANSWERED), false));
      expect(yield* storedMessage).toMatchObject({ transcriptSummary: { pendingClientTools: [] } });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("removes the rows of parts a message no longer has", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const calls: WriteCall[] = [];
      const spied = spyOn(db, calls);
      const trimmed = reply(DRAFTED.slice(0, 2));

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.step(reply(DRAFTED)).pipe(Effect.provideService(PrismaService, spied));
      yield* writer.step(trimmed).pipe(Effect.provideService(PrismaService, spied));

      expect(deletedIds(calls, "segment.deleteMany")).toStrictEqual(
        Array.sort([segmentIdAt(2), segmentIdAt(3)], Order.string),
      );
      expect(deletedIds(calls, "item.deleteMany")).toStrictEqual([itemIdAt(3), itemIdAt(4)]);
      expect(yield* storedRows).toEqual(expectedRows(trimmed, false));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("rewrites placeholder rows it did not write itself", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const pending = pendingTurnRows({
        conversationId: CONVERSATION_ID,
        parentEvent: parentEventOf(REPLY_ID),
        messageId: REPLY_ID,
        startedAt: 500,
      });

      yield* createReply;
      yield* db.memberAgentConversationAssistantSegment.createMany({
        data: Array.map(pending.segments, toPrismaSegmentCreate),
      });
      yield* db.memberAgentConversationEvent.createMany({ data: pending.events });

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.step(reply(STEP_ONE));

      expect(yield* storedRows).toEqual(expectedRows(reply(STEP_ONE), false));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("continues a stored message by diffing against its stored rows", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const calls: WriteCall[] = [];
      const answered = reply([...STEP_ONE, ...STEP_TWO]);

      yield* createReply;
      yield* storeRows(reply(STEP_ONE), false);

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.step(answered).pipe(Effect.provideService(PrismaService, spyOn(db, calls)));

      expect(callsOf(calls, "segment.findMany")).toHaveLength(1);
      expect(createdIds(calls, "item.createMany")).toStrictEqual([[itemIdAt(3)]]);
      expect(updatedIds(calls, "item.update")).toStrictEqual([]);
      expect(yield* storedRows).toEqual(expectedRows(answered, false));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps the shell's step timing current between steps and still seals", () =>
    Effect.gen(function* () {
      const answered = [...STEP_ONE, ...STEP_TWO];

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.step(reply(STEP_ONE, FIRST_STEP_TIMING));
      yield* writer.step(reply(answered, BOTH_STEPS_TIMING));

      const stepped = yield* storedMessage;

      expect(stepped.message).toStrictEqual({
        id: REPLY_ID,
        role: "assistant",
        metadata: { ...BOTH_STEPS_TIMING, traceId: STREAM_ID },
        parts: [],
      });
      expect(stepped.completedAt).toBeNull();

      yield* writer.step(reply(answered, FINISHED));

      expect((yield* storedMessage).message).toMatchObject({ metadata: BOTH_STEPS_TIMING });
      expect((yield* storedMessage).completedAt).toBeNull();

      yield* writer.seal(reply(answered, FINISHED));

      const sealed = yield* storedMessage;

      expect(sealed.message).toStrictEqual({
        id: REPLY_ID,
        role: "assistant",
        metadata: FINISHED,
        parts: [],
      });
      expect(sealed.completedAt).toBeInstanceOf(Date);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("stamps its own stream's trace id into a continued reply's step shells", () =>
    Effect.gen(function* () {
      const earlierTrace = { ...FINISHED, traceId: "transcript-writer-earlier-stream" };

      yield* createReply;

      const earlier = yield* makeTranscriptWriter({
        conversationId: CONVERSATION_ID,
        streamId: earlierTrace.traceId,
      });

      yield* earlier.seal(reply(STEP_ONE, earlierTrace));

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.reopen(REPLY_ID);
      yield* writer.step(reply([...STEP_ONE, ...STEP_TWO], earlierTrace));

      expect((yield* storedMessage).message).toStrictEqual({
        id: REPLY_ID,
        role: "assistant",
        metadata: { ...BOTH_STEPS_TIMING, traceId: STREAM_ID },
        parts: [],
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps the stored recovery mark through a resumed stream's shells", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* createReply;
      yield* db.memberAgentConversationAssistantMessage.update({
        where: { id: REPLY_ID },
        data: {
          message: { id: REPLY_ID, role: "assistant", parts: [], metadata: { recovery: RECOVERY } },
        },
      });

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.step(reply(STEP_ONE, FIRST_STEP_TIMING));

      expect((yield* storedMessage).message).toStrictEqual({
        id: REPLY_ID,
        role: "assistant",
        metadata: { ...FIRST_STEP_TIMING, recovery: RECOVERY, traceId: STREAM_ID },
        parts: [],
      });

      yield* writer.seal(reply([...STEP_ONE, ...STEP_TWO], FINISHED));

      expect((yield* storedMessage).message).toStrictEqual({
        id: REPLY_ID,
        role: "assistant",
        metadata: { ...FINISHED, recovery: RECOVERY },
        parts: [],
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("seal strips the message parts and marks the reply complete", () =>
    Effect.gen(function* () {
      const sealed = reply([...STEP_ONE, ...STEP_TWO], FINISHED);

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.step(reply(STEP_ONE));
      yield* writer.seal(sealed);

      const row = yield* storedMessage;

      expect(row.message).toStrictEqual({
        id: REPLY_ID,
        role: "assistant",
        metadata: FINISHED,
        parts: [],
      });
      expect(row.completedAt).toBeInstanceOf(Date);
      expect(row).toMatchObject({ persistedSteps: 2, persistedParts: 5, schemaVersion: 2 });
      expect(yield* storedRows).toEqual(expectedRows(sealed, true));

      const loaded = yield* loadAssistantTranscriptRows({
        conversationId: CONVERSATION_ID,
        messageId: REPLY_ID,
      });

      expect(plain(loaded.message)).toStrictEqual(plain(sealed));
      expect(loaded.fingerprints).toStrictEqual(
        transcriptRowFingerprints({ ...rowsOf(sealed, true), events: [] }),
      );
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("ignores a step that arrives after its message was sealed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const calls: WriteCall[] = [];
      const spied = spyOn(db, calls);

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.seal(reply(STEP_ONE));
      yield* writer
        .step(reply([...STEP_ONE, ...STEP_TWO]))
        .pipe(Effect.provideService(PrismaService, spied));

      expect(calls).toStrictEqual([]);
      expect(yield* storedRows).toEqual(expectedRows(reply(STEP_ONE), true));
      expect(yield* storedMessage).toMatchObject({ persistedSteps: 1 });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("seal drops a trailing chain that shows nothing, with its child event", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const calls: WriteCall[] = [];

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.step(reply(DANGLING));

      expect(yield* storedRows).toEqual(expectedRows(reply(DANGLING), false));

      yield* writer
        .seal(reply(DANGLING))
        .pipe(Effect.provideService(PrismaService, spyOn(db, calls)));

      expect(deletedIds(calls, "segment.deleteMany")).toStrictEqual([segmentIdAt(2)]);
      expect(updatedIds(calls, "item.update")).toStrictEqual([itemIdAt(2), itemIdAt(3)]);
      expect(yield* storedRows).toEqual(expectedRows(reply(DANGLING), true));
      expect(yield* storedMessage).toMatchObject({
        transcriptSummary: { chainCount: 1, lastSegment: { anchor: 1, kind: "text" } },
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("re-opens the chain a seal dropped when a reopened turn continues", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const calls: WriteCall[] = [];
      const continued = reply([...DANGLING, ...PICKED_UP]);

      yield* createReply;
      yield* storeRows(reply(DANGLING), true);

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.step(continued).pipe(Effect.provideService(PrismaService, spyOn(db, calls)));

      expect(callsOf(calls, "segment.findMany")).toHaveLength(1);
      expect(createdIds(calls, "segment.createMany")).toStrictEqual([[segmentIdAt(2)]]);
      expect(yield* storedRows).toEqual(expectedRows(continued, false));
      expect((yield* storedRows).events.map(({ id }) => id)).toContain(segmentIdAt(2));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("reopens a sealed message so its next step lands and clears completedAt", () =>
    Effect.gen(function* () {
      const answered = reply([...STEP_ONE, ...STEP_TWO]);

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.seal(reply(STEP_ONE, FINISHED));

      expect((yield* storedMessage).completedAt).toBeInstanceOf(Date);

      yield* writer.reopen(REPLY_ID);
      yield* writer.step(answered);

      const reopened = yield* storedMessage;

      expect(reopened.completedAt).toBeNull();
      expect(reopened).toMatchObject({ persistedSteps: 2, persistedParts: 5 });
      expect(yield* storedRows).toEqual(expectedRows(answered, false));

      yield* writer.step(reply([...STEP_ONE, ...STEP_TWO, ...STEP_TWO]));

      expect((yield* storedMessage).completedAt).toBeNull();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("re-seals a reopened message whose next write is its seal", () =>
    Effect.gen(function* () {
      const answered = reply([...STEP_ONE, ...STEP_TWO], FINISHED);

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.seal(reply(STEP_ONE));

      const firstSeal = (yield* storedMessage).completedAt;

      yield* writer.reopen(REPLY_ID);
      yield* writer.seal(answered);

      const resealed = yield* storedMessage;

      expect(firstSeal).toBeInstanceOf(Date);
      expect(resealed.completedAt).toBeInstanceOf(Date);
      expect(resealed.message).toMatchObject({ metadata: FINISHED });
      expect(yield* storedRows).toEqual(expectedRows(answered, true));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.live("tries a failed step write once, logs it, and lets the next step catch up", () => {
    const logger = warningLogger();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const attempts = yield* Ref.make(0);

      const answered = reply([...STEP_ONE, ...STEP_TWO]);

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);
      const outage = failingItemWrites({ db, attempts, failure: CONNECTION_FAILURE });
      const failed = yield* writer
        .step(reply(STEP_ONE))
        .pipe(Effect.provideService(PrismaService, outage), Effect.exit);

      expect(Exit.isSuccess(failed)).toBe(true);
      expect(yield* Ref.get(attempts)).toBe(1);
      expect(logger.warnings).toStrictEqual([["Assistant transcript step write failed"]]);
      expect((yield* storedRows).items).toStrictEqual([]);

      yield* writer.step(answered);

      expect(yield* storedRows).toEqual(expectedRows(answered, false));
    }).pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), logger.layer)));
  });

  it.live("lands a skipped middle step's rows with the step after it", () => {
    const logger = warningLogger();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const attempts = yield* Ref.make(0);

      const finished = reply([...STEP_ONE, ...STEP_TWO, ...WRAPPED_UP]);

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);
      const outage = failingItemWrites({ db, attempts, failure: CONNECTION_FAILURE });

      yield* writer.step(reply(STEP_ONE));
      yield* writer
        .step(reply([...STEP_ONE, ...STEP_TWO]))
        .pipe(Effect.provideService(PrismaService, outage));

      expect(yield* Ref.get(attempts)).toBe(1);
      expect(yield* storedMessage).toMatchObject({ persistedSteps: 1 });

      yield* writer.step(finished);

      expect(logger.warnings).toStrictEqual([["Assistant transcript step write failed"]]);
      expect(yield* storedRows).toEqual(expectedRows(finished, false));
      expect(yield* storedMessage).toMatchObject({ persistedSteps: 3, persistedParts: 8 });
    }).pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), logger.layer)));
  });

  it.live("does not retry a step write that breaks a constraint", () => {
    const logger = warningLogger();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const attempts = yield* Ref.make(0);

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);
      const broken = failingItemWrites({ db, attempts, failure: FOREIGN_KEY_FAILURE });

      yield* writer.step(reply(STEP_ONE)).pipe(Effect.provideService(PrismaService, broken));

      expect(yield* Ref.get(attempts)).toBe(1);
      expect(logger.warnings).toStrictEqual([["Assistant transcript step write failed"]]);
    }).pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), logger.layer)));
  });

  it.live("finishes an interrupted step write so the seal writes only the rest", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const started = yield* Deferred.make<void>();

      const calls: WriteCall[] = [];
      const answered = reply([...STEP_ONE, ...STEP_TWO], FINISHED);
      const slow = withItemCreateMany(db, (args) =>
        Deferred.succeed(started, undefined).pipe(
          Effect.zipRight(Effect.sleep("100 millis")),
          Effect.zipRight(db.memberAgentConversationAssistantItem.createMany(args)),
        ),
      );

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);
      const stepping = yield* writer
        .step(reply(STEP_ONE))
        .pipe(Effect.provideService(PrismaService, slow), Effect.fork);

      yield* Deferred.await(started);
      yield* Fiber.interrupt(stepping);
      yield* writer.seal(answered).pipe(Effect.provideService(PrismaService, spyOn(db, calls)));

      expect(createdIds(calls, "item.createMany")).toStrictEqual([[itemIdAt(3)]]);
      expect(yield* storedRows).toEqual(expectedRows(answered, true));
      expect(yield* storedMessage).toMatchObject({ persistedSteps: 2, schemaVersion: 2 });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.live("fails a seal with a safe reason once its retries run out", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const attempts = yield* Ref.make(0);

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);
      const outage = failingItemWrites({ db, attempts, failure: CONNECTION_FAILURE });
      const failure = yield* writer
        .seal(reply(STEP_ONE))
        .pipe(Effect.provideService(PrismaService, outage), Effect.flip);

      expect(yield* Ref.get(attempts)).toBe(3);
      expect(failure).toMatchObject({
        _tag: "TranscriptSealFailure",
        messageId: REPLY_ID,
        reason: "PrismaConnectionError",
      });
      expect(yield* storedMessage).toMatchObject({ completedAt: null });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("writeTranscriptDiff", () => {
  it.effect("revises a sealed message's columns only when asked to", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.seal(reply(ASKING));

      const loaded = yield* loadAssistantTranscriptRows({
        conversationId: CONVERSATION_ID,
        messageId: REPLY_ID,
      });
      const next = rowsOf(reply(ANSWERED), true);
      const change = {
        conversationId: CONVERSATION_ID,
        messageId: REPLY_ID,
        diff: diffTranscriptRows({ previous: loaded.fingerprints, next }),
        messageColumns: next.message,
        reopen: false,
      };

      yield* db.$transaction(writeTranscriptDiff({ ...change, messageWrite: { _tag: "Step" } }));

      expect(yield* storedMessage).toMatchObject({
        transcriptSummary: { pendingClientTools: [{ toolCallId: "choice-1" }] },
      });

      yield* db.$transaction(writeTranscriptDiff({ ...change, messageWrite: { _tag: "Revise" } }));

      expect(yield* storedMessage).toMatchObject({ transcriptSummary: { pendingClientTools: [] } });
      expect(yield* storedRows).toEqual(expectedRows(reply(ANSWERED), true));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("revises against the stored rows, so a stale stored row is rewritten", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* createReply;

      const writer = yield* makeTranscriptWriter(writerOptions);

      yield* writer.seal(reply(ASKING));
      yield* db.memberAgentConversationAssistantItem.update({
        where: { id: itemIdAt(0) },
        data: { hidden: false },
      });

      const loaded = yield* loadAssistantTranscriptRows({
        conversationId: CONVERSATION_ID,
        messageId: REPLY_ID,
      });
      const next = rowsOf(reply(ANSWERED), true);

      yield* db.$transaction(
        writeTranscriptDiff({
          conversationId: CONVERSATION_ID,
          messageId: REPLY_ID,
          diff: diffTranscriptRows({ previous: loaded.fingerprints, next }),
          messageColumns: next.message,
          messageWrite: { _tag: "Revise" },
          reopen: false,
        }),
      );

      expect(yield* storedRows).toEqual(expectedRows(reply(ANSWERED), true));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
