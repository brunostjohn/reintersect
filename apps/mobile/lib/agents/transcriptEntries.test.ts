/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { EntryEvent } from "./transcriptEntries";
import { transcriptEntries } from "./transcriptEntries";

const user = (id: string): EntryEvent => ({ id: `event-${id}`, userMessage: { id } });

const head = (id: string): EntryEvent => ({ id: `event-${id}`, assistantMessage: { id } });

const segment = (messageId: string, anchor: number): EntryEvent => ({
  id: `event-${messageId}-${anchor}`,
  parentId: `event-${messageId}`,
  assistantSegment: { assistantMessageId: messageId },
});

const message = (id: string, role: AgentUIMessage["role"]) =>
  ({ id, role, parts: [] }) as unknown as AgentUIMessage;

it("groups a reply head with its segment events in sort order", () => {
  const entries = transcriptEntries({
    events: [user("u1"), head("a1"), segment("a1", 0), segment("a1", 3), user("u2")],
    liveMessages: [],
  });

  expect(entries.map(({ kind, key }) => [kind, key])).toEqual([
    ["event", "event-u1"],
    ["turn", "a1"],
    ["event", "event-u2"],
  ]);
  expect(entries[1]?.kind === "turn" && entries[1].eventIds).toEqual([
    "event-a1",
    "event-a1-0",
    "event-a1-3",
  ]);
});

it("keeps segments whose head is outside the loaded window as one turn", () => {
  const entries = transcriptEntries({
    events: [segment("a1", 3), user("u2")],
    liveMessages: [],
  });
  const [turn] = entries;

  expect(turn?.kind === "turn" && turn.head).toBeUndefined();
  expect(turn?.kind === "turn" && turn.segments.length).toBe(1);
});

it("appends only live messages the transcript does not hold yet", () => {
  const entries = transcriptEntries({
    events: [user("u1"), segment("a1", 0)],
    liveMessages: [message("u1", "user"), message("a1", "assistant"), message("a2", "assistant")],
  });

  expect(entries.map(({ kind, key }) => [kind, key])).toEqual([
    ["event", "event-u1"],
    ["turn", "a1"],
    ["turn", "a2"],
  ]);
});
