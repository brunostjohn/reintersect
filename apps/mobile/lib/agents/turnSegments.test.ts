/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { TranscriptPart, TranscriptRows } from "@reintersect/database/agentTranscript";
import type { TurnMessageRecord } from "./types";
import { pendingTurnRows, transcriptRows } from "@reintersect/database/agentTranscript";
import { buildTurnSegments } from "./turnSegments";

const PARENT = { id: "event-1", sortPath: "0001" };

const PARTS = [
  { type: "step-start" },
  { type: "reasoning", text: "Looking around", state: "done" },
  {
    type: "tool-SearchConnectorTools",
    toolCallId: "call-1",
    state: "output-available",
    input: { queries: [] },
    output: {},
  },
  { type: "text", text: "Done.", state: "done" },
] as unknown as TranscriptPart[];

const rowsFor = (parts: readonly TranscriptPart[], settled = true) =>
  transcriptRows({
    conversationId: "conversation-1",
    parentEvent: PARENT,
    message: { id: "message-1", parts },
    settled,
  });

const messageOf = (rows: Pick<TranscriptRows, "message">): TurnMessageRecord => ({
  id: "message-1",
  schemaVersion: 2,
  message: { id: "message-1", role: "assistant", parts: [] },
  persistedSteps: rows.message.persistedSteps,
  persistedParts: rows.message.persistedParts,
  transcriptSummary: rows.message.transcriptSummary,
});

const live = (parts: readonly TranscriptPart[]) =>
  ({ id: "message-1", role: "assistant", parts }) as unknown as AgentUIMessage;

const shape = (segments: ReturnType<typeof buildTurnSegments>) =>
  segments.map(({ key, kind, persisted, itemCount, items }) => ({
    key,
    kind,
    persisted,
    itemCount,
    local: items.length,
  }));

it("renders persisted tiered segments without the footer", () => {
  const rows = rowsFor(PARTS);
  const segments = buildTurnSegments({
    messageId: "message-1",
    message: messageOf(rows),
    persisted: rows.segments,
    live: undefined,
    anchors: [],
  });

  expect(shape(segments)).toEqual([
    { key: "message-1:0", kind: "chain", persisted: true, itemCount: 2, local: 0 },
    { key: "message-1:3", kind: "text", persisted: true, itemCount: 0, local: 0 },
  ]);
});

it("folds a live-only reply into the same keys the persisted rows use", () => {
  const rows = rowsFor(PARTS);
  const persisted = buildTurnSegments({
    messageId: "message-1",
    message: messageOf(rows),
    persisted: rows.segments,
    live: undefined,
    anchors: [],
  });
  const streamed = buildTurnSegments({
    messageId: "message-1",
    message: undefined,
    persisted: [],
    live: live(PARTS),
    anchors: [],
  });

  expect(streamed.map(({ key, kind }) => [key, kind])).toEqual(
    persisted.map(({ key, kind }) => [key, kind]),
  );
  expect(streamed[0]?.items.map(({ partIndex }) => partIndex)).toEqual([1, 2]);
});

it("hands over to persisted rows once every live part is persisted", () => {
  const rows = rowsFor(PARTS);
  const segments = buildTurnSegments({
    messageId: "message-1",
    message: messageOf(rows),
    persisted: rows.segments,
    live: live(PARTS),
    anchors: [{ rawIndex: 0, partIndex: 0 }],
  });

  expect(segments.every(({ persisted, items }) => persisted && items.length === 0)).toBe(true);
});

it("merges live chain items into the pending persisted chain", () => {
  const rows = pendingTurnRows({
    conversationId: "conversation-1",
    parentEvent: PARENT,
    messageId: "message-1",
    startedAt: 1,
  });
  const segments = buildTurnSegments({
    messageId: "message-1",
    message: messageOf(rows),
    persisted: rows.segments,
    live: live(PARTS.slice(0, 2)),
    anchors: [],
  });

  expect(shape(segments)).toEqual([
    { key: "message-1:0", kind: "chain", persisted: true, itemCount: 1, local: 1 },
  ]);
});

it("appends live closers after the persisted open chain", () => {
  const rows = rowsFor(PARTS.slice(0, 3), false);
  const segments = buildTurnSegments({
    messageId: "message-1",
    message: messageOf(rows),
    persisted: rows.segments,
    live: live(PARTS),
    anchors: [],
  });

  expect(shape(segments)).toEqual([
    { key: "message-1:0", kind: "chain", persisted: true, itemCount: 2, local: 0 },
    { key: "message-1:3", kind: "text", persisted: false, itemCount: 0, local: 0 },
  ]);
  expect(segments[0]?.complete).toBe(true);
});

it("places a continued reply after the persisted parts", () => {
  const rows = rowsFor(PARTS);
  const segments = buildTurnSegments({
    messageId: "message-1",
    message: messageOf(rows),
    persisted: rows.segments,
    live: live([{ type: "step-start" }, { type: "text", text: "More." }] as TranscriptPart[]),
    anchors: [{ rawIndex: 0, partIndex: 4 }],
  });

  expect(segments.map(({ key, kind }) => [key, kind])).toEqual([
    ["message-1:0", "chain"],
    ["message-1:3", "text"],
    ["message-1:4", "chain"],
    ["message-1:5", "text"],
  ]);
});

it("folds legacy replies from their stored parts", () => {
  const segments = buildTurnSegments({
    messageId: "message-1",
    message: {
      id: "message-1",
      schemaVersion: 1,
      message: { id: "message-1", role: "assistant", parts: PARTS },
      persistedSteps: 1,
      persistedParts: 4,
      transcriptSummary: null,
    },
    persisted: [],
    live: undefined,
    anchors: [],
  });

  expect(shape(segments)).toEqual([
    { key: "message-1:0", kind: "chain", persisted: false, itemCount: 2, local: 2 },
    { key: "message-1:3", kind: "text", persisted: false, itemCount: 0, local: 0 },
  ]);
});
