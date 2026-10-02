import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { ChatTransport, UIMessageChunk } from "ai";
import type { LiveItem, LivePart, LiveStreamCursor, PersistedTurn } from "./types";
import {
  foldAssistantTranscript,
  summarizeTranscript,
  transcriptItemId,
  transcriptSegmentKey,
} from "@reintersect/database/agentTranscript";
import { Option, Predicate, Schema } from "effect";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reasoningGroupTitle } from "$lib/components/agents/parts/reasoningGroups";
import { AgentChat } from "./agentChat.svelte";
import { LiveChatState } from "./liveChatState.svelte";
import { LiveTurns, liveTurnsFor } from "./liveTurns.svelte";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();

  vi.unstubAllGlobals();
});

const track = (read: () => unknown) => {
  const counter = { runs: 0 };

  cleanups.push(
    $effect.root(() => {
      $effect(() => {
        read();
        counter.runs += 1;
      });
    }),
  );
  flushSync();

  return counter;
};

const field = (value: unknown, key: string) => (Predicate.isRecord(value) ? value[key] : undefined);

const parts = (...values: unknown[]) => values as LivePart[];

const assistant = (id: string, messageParts: LivePart[]): AgentUIMessage => ({
  id,
  role: "assistant",
  parts: messageParts,
});

const PARENT = { id: "turnevent", sortPath: "0001" };

const FROM_START: PersistedTurn = {
  parentEvent: PARENT,
  persistedSteps: 0,
  persistedParts: 0,
  lastSegment: null,
  chainCount: 0,
  fileChangeFingerprints: [],
};

const AFTER_FIRST_STEP: PersistedTurn = {
  parentEvent: PARENT,
  persistedSteps: 1,
  persistedParts: 3,
  lastSegment: {
    anchor: 2,
    kind: "text",
    complete: true,
    firstStepIndex: 0,
    lastStepIndex: 0,
    summary: null,
  },
  chainCount: 1,
  fileChangeFingerprints: [],
};

const PENDING_CHAIN: PersistedTurn = {
  parentEvent: PARENT,
  persistedSteps: 0,
  persistedParts: 0,
  lastSegment: {
    anchor: 0,
    kind: "chain",
    complete: false,
    firstStepIndex: 0,
    lastStepIndex: 0,
    summary: { startedAt: 1000, chainOrdinal: 0 },
  },
  chainCount: 1,
  fileChangeFingerprints: [],
};

const firstStep = () =>
  parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "text", state: "done", text: "Here is the plan." },
  );

const laterSteps = () =>
  parts(
    { type: "step-start", startedAt: 4000 },
    {
      type: "tool-SearchConnectorTools",
      state: "output-available",
      toolCallId: "search-1",
      input: { queries: [] },
      output: {},
    },
    { type: "step-start", startedAt: 5000 },
    { type: "reasoning", state: "done", text: "**Checking**" },
    { type: "text", state: "streaming", text: "Done" },
  );

const keysOf = (rows: readonly { key: string }[]) => rows.map(({ key }) => key);

const expectedTail = (messageParts: readonly LivePart[], after: number) => {
  const full = foldAssistantTranscript(messageParts as readonly TranscriptPart[]);

  return {
    rows: full.segments
      .filter(({ anchor }) => anchor > after)
      .map(({ anchor }) => transcriptSegmentKey("m1", anchor)),
    items: full.items
      .filter(({ hidden, partIndex }) => !hidden && partIndex > after)
      .map(({ partIndex }) => transcriptItemId("m1", partIndex)),
  };
};

const resumedAt = (turns: LiveTurns, cursor: LiveStreamCursor) => {
  const message = assistant(cursor.messageId, []);

  turns.flush([message]);
  turns.cursor(cursor);

  return message;
};

describe("LiveTurns reconciling", () => {
  it("coalesces scheduled reconciles into one frame and reconciles at once on flush", () => {
    const frames: (() => void)[] = [];

    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => frames.push(callback));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());

    const turns = new LiveTurns("conversation");
    const message = assistant("m1", parts({ type: "step-start" }));

    turns.setPersisted("m1", FROM_START);
    turns.schedule([message]);
    message.parts.push(...parts({ type: "text", state: "streaming", text: "Hi" }));
    turns.schedule([message]);

    expect(frames).toHaveLength(1);
    expect(turns.liveRows("m1")).toHaveLength(0);
    expect(turns.version).toBe(0);

    frames[0]?.();

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:0", "m1:1"]);
    expect(turns.version).toBe(1);

    message.parts.push(
      ...parts({ type: "step-start" }, { type: "text", state: "done", text: "More" }),
    );
    turns.flush([message]);

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:0", "m1:1", "m1:2", "m1:3"]);
    expect(turns.version).toBe(2);
    expect(frames).toHaveLength(1);
  });

  it("streams a text delta into the leaf without replacing rows or items", () => {
    const turns = new LiveTurns("conversation");
    const text = { type: "text", state: "streaming", text: "Hel" };
    const message = assistant(
      "m1",
      parts(
        { type: "step-start" },
        { type: "reasoning", state: "done", text: "**Planning**" },
        {
          type: "tool-SearchConnectorTools",
          state: "input-available",
          toolCallId: "s1",
          input: {},
        },
        text,
      ),
    );

    turns.setPersisted("m1", FROM_START);
    turns.flush([message]);

    const rows = turns.liveRows("m1");
    const items = turns.liveItems("m1", 0);
    const rowsReader = track(() => turns.liveRows("m1"));
    const itemsReader = track(() => turns.liveItems("m1", 0));
    const textReader = track(() => field(turns.liveRows("m1")[1]?.assistantSegment.part, "text"));
    const reasoningReader = track(() => field(turns.liveItems("m1", 0)[0]?.part, "text"));

    text.text += "lo";
    turns.flush([message]);
    flushSync();

    expect(keysOf(rows)).toStrictEqual(["m1:0", "m1:3"]);
    expect(turns.liveRows("m1")).toBe(rows);
    expect(turns.liveItems("m1", 0)).toBe(items);
    expect(field(rows[1]?.assistantSegment.part, "text")).toBe("Hello");
    expect(rows[1]?.assistantSegment.part).not.toBe(text);
    expect(rowsReader.runs).toBe(1);
    expect(itemsReader.runs).toBe(1);
    expect(textReader.runs).toBe(2);
    expect(reasoningReader.runs).toBe(1);
  });

  it("appends a new step's tool call to the persisted open chain, then completes it", () => {
    const turns = new LiveTurns("conversation");
    const message = assistant(
      "m1",
      parts({ type: "step-start" }, { type: "reasoning", state: "done", text: "**Planning**" }),
    );

    turns.setPersisted("m1", PENDING_CHAIN);
    turns.flush([message]);

    const [thought] = turns.liveItems("m1", 0);

    expect(turns.liveRows("m1")).toHaveLength(0);
    expect(turns.openChainPatch("m1", 0)).toMatchObject({
      complete: false,
      lastStepIndex: 0,
      added: { itemCount: 1 },
    });

    message.parts.push(
      ...parts(
        { type: "step-start" },
        { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "s1" },
      ),
    );
    turns.flush([message]);

    expect(turns.liveItems("m1", 0).map(({ key }) => key)).toStrictEqual(["m1:1", "m1:3"]);
    expect(turns.liveItems("m1", 0)[0]).toBe(thought);
    expect(turns.openChainPatch("m1", 0)).toMatchObject({
      complete: false,
      lastStepIndex: 1,
      added: { itemCount: 2 },
    });

    message.parts.push(...parts({ type: "text", state: "streaming", text: "Found it." }));
    turns.flush([message]);

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:4"]);
    expect(turns.liveRows("m1")[0]?.assistantSegment.kind).toBe("text");
    expect(turns.openChainPatch("m1", 0)?.complete).toBe(true);
    expect(turns.openChainPatch("m1", 4)).toBeUndefined();
  });

  it("closes a live chain row when text follows it", () => {
    const turns = new LiveTurns("conversation");

    turns.setPersisted("m1", AFTER_FIRST_STEP);

    const message = resumedAt(turns, { messageId: "m1", step: 1, partIndex: 3 });

    message.parts.push(...laterSteps().slice(0, 2));
    turns.flush([message]);

    const [chain] = turns.liveRows("m1");

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:3"]);
    expect(chain?.assistantSegment).toMatchObject({
      kind: "chain",
      complete: false,
      summary: { complete: false, itemCount: 1 },
    });

    message.parts.push(...parts({ type: "text", state: "streaming", text: "Found it." }));
    turns.flush([message]);

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:3", "m1:5"]);
    expect(turns.liveRows("m1")[0]?.assistantSegment).toMatchObject({
      complete: true,
      summary: { complete: true },
    });
  });
});

describe("LiveTurns cursors and handover", () => {
  it("maps a resumed stream onto the keys the full message folds to", () => {
    const turns = new LiveTurns("conversation");
    const later = laterSteps();

    turns.setPersisted("m1", AFTER_FIRST_STEP);

    const message = resumedAt(turns, { messageId: "m1", step: 1, partIndex: 3 });

    message.parts.push(...later.slice(0, 2));
    turns.flush([message]);
    turns.cursor({ messageId: "m1", step: 2, partIndex: 5 });
    message.parts.push(...later.slice(2));
    turns.flush([message]);

    const expected = expectedTail([...firstStep(), ...later], 2);

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(expected.rows);
    expect(keysOf(turns.liveItems("m1", 3))).toStrictEqual(expected.items);
  });

  it("never shrinks visible text when a replay restarts the same step", () => {
    const turns = new LiveTurns("conversation");
    const first = resumedAt(turns, { messageId: "m1", step: 0, partIndex: 0 });

    turns.setPersisted("m1", FROM_START);
    first.parts.push(
      ...parts({ type: "step-start" }, { type: "text", state: "streaming", text: "Hello world" }),
    );
    turns.flush([first]);

    const rows = turns.liveRows("m1");
    const replay = resumedAt(turns, { messageId: "m1", step: 0, partIndex: 0 });
    const replayed = { type: "text", state: "streaming", text: "Hel" };

    replay.parts.push(...parts({ type: "step-start" }, replayed));
    turns.flush([replay]);

    expect(turns.liveRows("m1")).toBe(rows);
    expect(field(rows[1]?.assistantSegment.part, "text")).toBe("Hello world");

    replayed.text = "Hello world!";
    turns.flush([replay]);

    expect(field(rows[1]?.assistantSegment.part, "text")).toBe("Hello world!");
  });

  it("keeps the stored tail when a remounted chat holds only a skeleton", () => {
    const turns = new LiveTurns("conversation");
    const message = assistant("m1", [...firstStep(), ...laterSteps()]);

    turns.setPersisted("m1", FROM_START);
    turns.flush([message]);

    const rows = turns.liveRows("m1");

    turns.flush([assistant("m1", [])]);

    expect(turns.liveRows("m1")).toBe(rows);
    expect(keysOf(rows)).toStrictEqual(["m1:0", "m1:2", "m1:3", "m1:7"]);
  });

  it("drops steps from live output as Zero persists them", () => {
    const turns = new LiveTurns("conversation");
    const message = assistant("m1", [...firstStep(), ...laterSteps()]);

    turns.setPersisted("m1", FROM_START);
    turns.flush([message]);

    const { version } = turns;

    turns.setPersisted("m1", AFTER_FIRST_STEP);

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:3", "m1:7"]);
    expect(turns.liveItems("m1", 0)).toHaveLength(0);
    expect(turns.version).toBe(version + 1);

    turns.setPersisted("m1", { ...AFTER_FIRST_STEP });

    expect(turns.version).toBe(version + 1);

    turns.setPersisted("m1", {
      parentEvent: PARENT,
      persistedSteps: 3,
      persistedParts: 8,
      lastSegment: {
        anchor: 7,
        kind: "text",
        complete: true,
        firstStepIndex: 2,
        lastStepIndex: 2,
        summary: null,
      },
      chainCount: 2,
      fileChangeFingerprints: [],
    });

    expect(turns.liveRows("m1")).toHaveLength(0);
    expect(turns.liveItems("m1", 3)).toHaveLength(0);
  });

  it("reports the trailing message and keeps its identity while it stays put", () => {
    const turns = new LiveTurns("conversation");
    const reply = assistant("m1", []);

    turns.flush([{ id: "u1", role: "user", parts: [{ type: "text", text: "Hi" }] }, reply]);

    const { trailing } = turns;

    expect(trailing).toStrictEqual({ id: "m1", role: "assistant" });

    turns.flush([reply]);

    expect(turns.trailing).toBe(trailing);

    turns.flush([{ id: "u2", role: "user", parts: [{ type: "text", text: "More" }] }]);

    expect(turns.trailing).toStrictEqual({ id: "u2", role: "user" });

    turns.flush([]);

    expect(turns.trailing).toBeUndefined();
  });

  it("lands a pending reconcile when the page visibility changes while frames are paused", () => {
    const frames: (() => void)[] = [];

    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => frames.push(callback));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());

    const turns = new LiveTurns("conversation");
    const message = assistant("m1", parts({ type: "step-start" }));

    turns.setPersisted("m1", FROM_START);
    turns.schedule([message]);
    message.parts.push(...parts({ type: "text", state: "streaming", text: "Hi" }));
    turns.schedule([message]);

    expect(turns.liveRows("m1")).toHaveLength(0);

    document.dispatchEvent(new Event("visibilitychange"));

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:0", "m1:1"]);
    expect(frames).toHaveLength(1);

    const { version } = turns;

    document.dispatchEvent(new Event("visibilitychange"));

    expect(turns.version).toBe(version);
  });
});

const StreamCursorPart = Schema.Struct({
  type: Schema.Literal("data-streamCursor"),
  data: Schema.Struct({ messageId: Schema.String, step: Schema.Number, partIndex: Schema.Number }),
});

const RESUMED_CHUNKS: readonly UIMessageChunk[] = [
  { type: "start", messageId: "m1" },
  {
    type: "data-streamCursor",
    transient: true,
    data: { messageId: "m1", step: 1, partIndex: 3 },
  },
  { type: "start-step" },
  {
    type: "tool-input-available",
    toolCallId: "search-1",
    toolName: "SearchConnectorTools",
    input: { queries: [] },
  },
  { type: "tool-output-available", toolCallId: "search-1", output: {} },
  { type: "finish-step" },
  {
    type: "data-streamCursor",
    transient: true,
    data: { messageId: "m1", step: 2, partIndex: 5 },
  },
  { type: "start-step" },
  { type: "reasoning-start", id: "reasoning-1" },
  { type: "reasoning-delta", id: "reasoning-1", delta: "**Checking**" },
  { type: "reasoning-end", id: "reasoning-1" },
  { type: "text-start", id: "text-1" },
  { type: "text-delta", id: "text-1", delta: "Do" },
  { type: "text-delta", id: "text-1", delta: "ne" },
  { type: "text-end", id: "text-1" },
  { type: "finish-step" },
  { type: "finish" },
];

const streamOf = (chunks: readonly UIMessageChunk[]) =>
  new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });

const transport: ChatTransport<AgentUIMessage> = {
  sendMessages: () => Promise.resolve(streamOf(RESUMED_CHUNKS)),
  reconnectToStream: () => Promise.resolve(streamOf(RESUMED_CHUNKS)),
};

const textChunks = (id: string, delta: string): readonly UIMessageChunk[] => [
  { type: "text-start", id },
  { type: "text-delta", id, delta },
  { type: "text-end", id },
];

const REWRITE_RESUME_CHUNKS: readonly UIMessageChunk[] = [
  { type: "start", messageId: "m1" },
  {
    type: "data-streamCursor",
    transient: true,
    data: { messageId: "m1", step: 1, partIndex: 3 },
  },
  { type: "start-step" },
  ...textChunks("text-2", "Recovered."),
  ...textChunks("text-3", "Failed after all."),
  { type: "finish-step" },
  {
    type: "data-streamCursor",
    transient: true,
    data: { messageId: "m1", step: 2, partIndex: 6 },
  },
  { type: "start-step" },
  ...textChunks("text-4", "Done."),
  { type: "finish-step" },
  { type: "finish" },
];

const agentError = (phase: string) =>
  parts({ type: "data-agentError", id: "agent-error", data: { phase } });

const persistedAfter = (persistedParts: readonly LivePart[]): PersistedTurn => {
  const fold = foldAssistantTranscript(persistedParts as readonly TranscriptPart[]);
  const { lastSegment, chainCount, fileChangeFingerprints } = summarizeTranscript({ fold });

  return {
    parentEvent: PARENT,
    persistedSteps: fold.stepCount,
    persistedParts: fold.partCount,
    lastSegment,
    chainCount,
    fileChangeFingerprints,
  };
};

describe("LiveTurns behind AgentChat", () => {
  it("folds a resumed stream with cursor chunks onto the full message's keys", async () => {
    const turns = new LiveTurns("conversation");
    const chat = new AgentChat({
      transport,
      sink: turns,
      messages: [assistant("m1", [])],
      onData: (part) => {
        const cursor = Schema.decodeUnknownOption(StreamCursorPart)(part);

        if (Option.isSome(cursor)) turns.cursor(cursor.value.data);
      },
    });

    turns.setPersisted("m1", AFTER_FIRST_STEP);
    await chat.resumeStream();

    const raw = chat.messages.at(-1)?.parts ?? [];
    const expected = expectedTail([...firstStep(), ...raw], 2);
    const text = turns.liveRows("m1").at(-1)?.assistantSegment.part;

    expect(raw.map(({ type }) => type)).toStrictEqual([
      "step-start",
      "tool-SearchConnectorTools",
      "step-start",
      "reasoning",
      "text",
    ]);
    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(expected.rows);
    expect(keysOf(turns.liveItems("m1", 3))).toStrictEqual(expected.items);
    expect(field(text, "text")).toBe("Done");
    expect(text).not.toBe(raw.at(-1));
    expect(chat.status).toBe("ready");
  });
  it("folds a resumed stream past an earlier step's data rewrite onto the full message's keys", async () => {
    const turns = new LiveTurns("conversation");
    const chat = new AgentChat({
      transport: {
        sendMessages: () => Promise.resolve(streamOf(REWRITE_RESUME_CHUNKS)),
        reconnectToStream: () => Promise.resolve(streamOf(REWRITE_RESUME_CHUNKS)),
      },
      sink: turns,
      messages: [assistant("m1", [])],
      onData: (part) => {
        const cursor = Schema.decodeUnknownOption(StreamCursorPart)(part);

        if (Option.isSome(cursor)) turns.cursor(cursor.value.data);
      },
    });
    const persistedStep = parts({ type: "step-start" }, ...agentError("retrying"), {
      type: "text",
      state: "done",
      text: "Retrying.",
    });
    const persisted = persistedAfter(persistedStep);

    turns.setPersisted("m1", persisted);
    await chat.resumeStream();

    const raw = chat.messages.at(-1)?.parts ?? [];
    const full = [
      ...parts({ type: "step-start" }),
      ...agentError("failed"),
      ...persistedStep.slice(2),
      ...raw,
    ];
    const expected = expectedTail(full, persisted.lastSegment?.anchor ?? -1);

    expect(raw.map(({ type }) => type)).toStrictEqual([
      "step-start",
      "text",
      "text",
      "step-start",
      "text",
    ]);
    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(expected.rows);
    expect(
      turns.liveRows("m1").some(({ assistantSegment }) => assistantSegment.kind === "error"),
    ).toBe(false);
    expect(field(turns.liveRows("m1").at(-1)?.assistantSegment.part, "text")).toBe("Done.");
  });
});

describe("liveTurnsFor", () => {
  it("keeps the eight most recently opened conversations", () => {
    const first = liveTurnsFor("lru-0");
    const others = Array.from({ length: 7 }, (_unused, index) => liveTurnsFor(`lru-${index + 1}`));

    expect(liveTurnsFor("lru-0")).toBe(first);

    liveTurnsFor("lru-8");

    expect(liveTurnsFor("lru-0")).toBe(first);
    expect(liveTurnsFor("lru-1")).not.toBe(others[0]);
    expect(liveTurnsFor("lru-3")).toBe(others[2]);
    expect(first.conversationId).toBe("lru-0");
  });
});

const cursorChunk = (step: number, partIndex: number): UIMessageChunk => ({
  type: "data-streamCursor",
  transient: true,
  data: { messageId: "m1", step, partIndex },
});

const RETRYING: UIMessageChunk = {
  type: "data-agentError",
  id: "agent-error",
  data: {
    kind: "provider-overloaded",
    phase: "retrying",
    provider: null,
    title: "Busy",
    retryable: true,
  },
};

const REPLY_CHUNKS: readonly UIMessageChunk[] = [
  { type: "start-step" },
  ...textChunks("text-1", "Answer."),
  { type: "finish-step" },
  { type: "finish" },
];

const controlledStream = () => {
  const holder: { controller?: ReadableStreamDefaultController<UIMessageChunk> } = {};
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      holder.controller = controller;
    },
  });

  return {
    stream,
    push: (chunks: readonly UIMessageChunk[]) => {
      for (const chunk of chunks) holder.controller?.enqueue(chunk);
    },
    close: () => holder.controller?.close(),
  };
};

const cursorChat = (turns: LiveTurns, stream: ReadableStream<UIMessageChunk>) =>
  new AgentChat({
    transport: {
      sendMessages: () => Promise.resolve(stream),
      reconnectToStream: () => Promise.resolve(stream),
    },
    sink: turns,
    messages: [assistant("m1", [])],
    onData: (part) => {
      const cursor = Schema.decodeUnknownOption(StreamCursorPart)(part);

      if (Option.isSome(cursor)) turns.cursor(cursor.value.data);
    },
  });

describe("LiveTurns through retries", () => {
  it("shows a continuation's retry card while it backs off and keys the reply like the server", async () => {
    const turns = new LiveTurns("conversation");
    const opening = controlledStream();
    const chat = cursorChat(turns, opening.stream);

    turns.setPersisted("m1", AFTER_FIRST_STEP);

    const resumed = chat.resumeStream();

    opening.push([{ type: "start", messageId: "m1" }, cursorChunk(1, 3), RETRYING]);
    await vi.waitFor(() => expect(chat.messages.at(-1)?.parts).toHaveLength(1));
    turns.flush(chat.messages);

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:3"]);
    expect(turns.liveRows("m1")[0]?.assistantSegment).toMatchObject({
      kind: "error",
      part: { type: "data-agentError", data: { phase: "retrying" } },
    });

    opening.push([cursorChunk(1, 4), ...REPLY_CHUNKS]);
    opening.close();
    await resumed;

    const full = [...firstStep(), ...(chat.messages.at(-1)?.parts ?? [])];

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:3", "m1:4", "m1:5"]);
    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(expectedTail(full, 2).rows);

    turns.setPersisted("m1", persistedAfter(full));

    expect(turns.liveRows("m1")).toHaveLength(0);
  });

  it("keys a resumed reply like the server when the resume skipped an unpersisted retry card", async () => {
    const turns = new LiveTurns("conversation");
    const opening = controlledStream();
    const chat = cursorChat(turns, opening.stream);

    turns.setPersisted("m1", AFTER_FIRST_STEP);
    opening.push([{ type: "start", messageId: "m1" }, cursorChunk(1, 4), ...REPLY_CHUNKS]);
    opening.close();
    await chat.resumeStream();

    const full = [
      ...firstStep(),
      ...agentError("recovered"),
      ...(chat.messages.at(-1)?.parts ?? []),
    ];

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:4", "m1:5"]);
    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(expectedTail(full, 3).rows);
  });
});

const countingReads = (values: readonly LivePart[]) => {
  const reads = { count: 0 };
  const counted = new Proxy([...values], {
    get: (target, key, receiver) => {
      if (Predicate.isString(key) && /^\d+$/.test(key)) reads.count += 1;

      return Reflect.get(target, key, receiver);
    },
  });

  return { parts: counted, reads };
};

const watchedReads = (value: object) => {
  const reads = { count: 0 };
  const watched = new Proxy(value, {
    get: (target, key, receiver) => {
      reads.count += 1;

      return Reflect.get(target, key, receiver);
    },
  });

  return { value: watched, reads };
};

describe("LiveTurns per-frame work", () => {
  it("leaves finished turns and frozen steps untouched while the latest turn streams", () => {
    const turns = new LiveTurns("conversation");
    const finished = Array.from({ length: 20 }, (_unused, index) => {
      const id = `done-${index}`;
      const counted = countingReads([...firstStep(), ...laterSteps()]);

      turns.setPersisted(id, persistedAfter(counted.parts));

      return { message: assistant(id, counted.parts), reads: counted.reads };
    });
    const plan = watchedReads({ type: "reasoning", state: "done", text: "**Planning**" });
    const text = { type: "text", state: "streaming", text: "Wor" };
    const active = assistant(
      "m1",
      parts({ type: "step-start" }, plan.value, { type: "step-start" }, text),
    );
    const messages = [...finished.map(({ message }) => message), active];

    turns.setPersisted("m1", FROM_START);
    turns.flush(messages);

    for (const { reads } of [...finished, plan]) reads.count = 0;

    for (const delta of ["k", "i", "n", "g"]) {
      text.text += delta;
      turns.flush(messages);
    }

    expect(finished.map(({ reads }) => reads.count)).toStrictEqual(finished.map(() => 0));
    expect(plan.reads.count).toBe(0);
    expect(field(turns.liveRows("m1").at(-1)?.assistantSegment.part, "text")).toBe("Working");
  });
});

describe("LiveTurns timing and release", () => {
  it("keeps a part's first timing when a reconnect replay catches up", () => {
    const turns = new LiveTurns("conversation");
    const first = resumedAt(turns, { messageId: "m1", step: 0, partIndex: 0 });

    turns.setPersisted("m1", FROM_START);
    first.parts.push(
      ...parts(
        { type: "step-start", startedAt: 1000 },
        { type: "reasoning", state: "done", text: "**Plan**", startedAt: 1000, finishedAt: 13_000 },
        { type: "text", state: "streaming", text: "Hel" },
      ),
    );
    turns.flush([first]);

    const replay = resumedAt(turns, { messageId: "m1", step: 0, partIndex: 0 });

    replay.parts.push(
      ...parts(
        { type: "step-start", startedAt: 50_000 },
        {
          type: "reasoning",
          state: "done",
          text: "**Plan**",
          startedAt: 50_000,
          finishedAt: 50_100,
        },
        { type: "text", state: "streaming", text: "Hello" },
      ),
    );
    turns.flush([replay]);

    expect(turns.liveItems("m1", 0)[0]?.part).toMatchObject({
      startedAt: 1000,
      finishedAt: 13_000,
    });

    replay.parts.push(
      ...parts({ type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "s1" }),
    );
    turns.flush([replay]);

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:0", "m1:2", "m1:3"]);
    expect(turns.liveRows("m1")[0]?.assistantSegment.summary).toMatchObject({ startedAt: 1000 });
  });

  it("lets go of a disposed chat's messages once released", () => {
    const turns = new LiveTurns("conversation");
    const message = assistant("m1", firstStep());

    turns.setPersisted("m1", FROM_START);
    turns.flush([message]);
    turns.release();
    message.parts.push(...laterSteps());
    turns.setPersisted("m1", AFTER_FIRST_STEP);

    expect(turns.liveRows("m1")).toHaveLength(0);

    turns.cursor({ messageId: "m1", step: 1, partIndex: 3 });
    turns.flush([assistant("m1", laterSteps())]);

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:3", "m1:7"]);
  });

  it("ignores a released chat's late status flush and keeps the next chat's writes", () => {
    const turns = new LiveTurns("conversation");
    const message = assistant("m1", firstStep());
    const disposed = new LiveChatState({ messages: [message], sink: turns });

    turns.setPersisted("m1", FROM_START);
    disposed.status = "streaming";

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:0", "m1:2"]);

    turns.release();
    message.parts.push(...laterSteps());
    disposed.status = "ready";

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:0", "m1:2"]);

    turns.setPersisted("m1", AFTER_FIRST_STEP);

    expect(turns.liveRows("m1")).toHaveLength(0);

    const next = new LiveChatState({ messages: [], sink: turns });

    turns.cursor({ messageId: "m1", step: 1, partIndex: 3 });
    next.messages = [assistant("m1", laterSteps())];
    next.status = "submitted";

    expect(keysOf(turns.liveRows("m1"))).toStrictEqual(["m1:3", "m1:7"]);
  });
});

const SLOW_HEADING_DELTAS = ["**Taking ", "it ", "slow**\nThis "];

const SLOW_BODY_DELTAS = ["stream ", "is ", "deliberately "];

const reasoningTitleOf = (item: LiveItem | undefined) =>
  item !== undefined && "headed" in item.preview
    ? reasoningGroupTitle([{ part: item.preview, partIndex: item.partIndex }]).text
    : undefined;

describe("LiveTurns streamed reasoning", () => {
  it("names the step after its heading once the heading closes, mid-thought", async () => {
    const turns = new LiveTurns("conversation");
    const opening = controlledStream();
    const chat = cursorChat(turns, opening.stream);
    const rawText = () => field(chat.messages.at(-1)?.parts.at(-1), "text");
    const thought = () => turns.liveItems("m1", 0)[0];

    const deliver = async (delta: string) => {
      const before = rawText();

      opening.push([{ type: "reasoning-delta", id: "reasoning-1", delta }]);
      await vi.waitFor(() => expect(rawText()).not.toBe(before));
      turns.flush(chat.messages);
    };

    turns.setPersisted("m1", PENDING_CHAIN);

    const resumed = chat.resumeStream();

    opening.push([
      { type: "start", messageId: "m1" },
      cursorChunk(0, 0),
      { type: "start-step" },
      { type: "reasoning-start", id: "reasoning-1" },
    ]);
    await vi.waitFor(() => expect(rawText()).toBe(""));
    turns.flush(chat.messages);

    const [opener, growing, closing] = SLOW_HEADING_DELTAS;

    await deliver(opener);
    await deliver(growing);

    expect(reasoningTitleOf(thought())).not.toMatch(/^Taking it slow/);

    await deliver(closing);

    expect(reasoningTitleOf(thought())).toMatch(/^Taking it slow/);
    expect(thought()?.preview).toMatchObject({ headed: true, hasDetail: true });

    opening.push([
      { type: "reasoning-end", id: "reasoning-1" },
      { type: "finish-step" },
      { type: "finish" },
    ]);
    opening.close();
    await resumed;
  });

  it("streams the thought's body through the live leaf without refolding the chain", async () => {
    const turns = new LiveTurns("conversation");
    const opening = controlledStream();
    const chat = cursorChat(turns, opening.stream);
    const rawText = () => field(chat.messages.at(-1)?.parts.at(-1), "text");

    const deliver = async (delta: string) => {
      const before = rawText();

      opening.push([{ type: "reasoning-delta", id: "reasoning-1", delta }]);
      await vi.waitFor(() => expect(rawText()).not.toBe(before));
      turns.flush(chat.messages);
    };

    turns.setPersisted("m1", PENDING_CHAIN);

    const resumed = chat.resumeStream();

    opening.push([
      { type: "start", messageId: "m1" },
      cursorChunk(0, 0),
      { type: "start-step" },
      { type: "reasoning-start", id: "reasoning-1" },
    ]);
    await vi.waitFor(() => expect(rawText()).toBe(""));
    turns.flush(chat.messages);

    for (const delta of SLOW_HEADING_DELTAS) await deliver(delta);

    const items = turns.liveItems("m1", 0);
    const bodyReader = track(() => field(turns.liveItems("m1", 0)[0]?.part, "text"));
    const itemsReader = track(() => turns.liveItems("m1", 0));
    const bodies: unknown[] = [];

    for (const delta of SLOW_BODY_DELTAS) {
      await deliver(delta);
      flushSync();
      bodies.push(field(turns.liveItems("m1", 0)[0]?.part, "text"));
    }

    expect(bodies).toStrictEqual([
      "**Taking it slow**\nThis stream ",
      "**Taking it slow**\nThis stream is ",
      "**Taking it slow**\nThis stream is deliberately ",
    ]);
    expect(turns.liveItems("m1", 0)).toBe(items);
    expect(itemsReader.runs).toBe(1);
    expect(bodyReader.runs).toBe(1 + SLOW_BODY_DELTAS.length);
    expect(reasoningTitleOf(turns.liveItems("m1", 0)[0])).toMatch(/^Taking it slow/);

    opening.push([
      { type: "reasoning-end", id: "reasoning-1" },
      { type: "finish-step" },
      { type: "finish" },
    ]);
    opening.close();
    await resumed;
  });
});
