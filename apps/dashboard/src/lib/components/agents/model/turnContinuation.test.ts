import type { AgentEventRow } from "$lib/components/agents/model/agentRow";
import { describe, expect, it } from "vitest";
import { continuationHeadMessageIds } from "$lib/components/agents/model/turnContinuation";

const userEvent = (id: string) =>
  ({ id, sortPath: id, userMessage: { id: `${id}-message` } }) as unknown as AgentEventRow;

const assistantEvent = (id: string) =>
  ({ id, sortPath: id, assistantMessage: { id: `${id}-message` } }) as unknown as AgentEventRow;

const compactionEvent = (id: string) =>
  ({
    id,
    sortPath: id,
    systemEvent: {
      id: `${id}-system`,
      kind: "compaction",
      actorId: null,
      createdAt: 1,
      data: { status: "done", summary: "s", durationMs: 1 },
    },
  }) as unknown as AgentEventRow;

const streamEvent = (messageId: string, role: "assistant" | "user") =>
  ({
    id: messageId,
    sortPath: messageId,
    localMessage: { id: messageId, role, parts: [] },
  }) as unknown as AgentEventRow;

const heads = (loaded: readonly AgentEventRow[], tail: readonly AgentEventRow[] = []) => [
  ...continuationHeadMessageIds({ loaded, tail }),
];

describe("continuationHeadMessageIds", () => {
  it("is empty for a transcript with nothing to join", () => {
    expect(heads([])).toEqual([]);
    expect(heads([userEvent("u1"), assistantEvent("a1")])).toEqual([]);
  });

  it("joins the halves of a reply split by a compaction", () => {
    expect(
      heads([userEvent("u1"), assistantEvent("a1"), compactionEvent("c1"), assistantEvent("a2")]),
    ).toEqual(["a1-message"]);
  });

  it("joins every half of a reply split more than once", () => {
    expect(
      heads([
        userEvent("u1"),
        assistantEvent("a1"),
        compactionEvent("c1"),
        assistantEvent("a2"),
        compactionEvent("c2"),
        assistantEvent("a3"),
      ]),
    ).toEqual(["a1-message", "a2-message"]);
  });

  it("leaves a reply that never continued past the compaction alone", () => {
    expect(heads([userEvent("u1"), assistantEvent("a1"), compactionEvent("c1")])).toEqual([]);
  });

  it("does not join replies that a new prompt separates", () => {
    expect(
      heads([
        assistantEvent("a1"),
        compactionEvent("c1"),
        userEvent("u1"),
        assistantEvent("a2"),
        compactionEvent("c2"),
      ]),
    ).toEqual([]);
  });

  it("joins a streaming half that has not been persisted yet", () => {
    expect(
      heads(
        [userEvent("u1"), assistantEvent("a1"), compactionEvent("c1")],
        [streamEvent("a2-message", "assistant")],
      ),
    ).toEqual(["a1-message"]);
  });

  it("ignores a tail row that already landed in the loaded run", () => {
    expect(
      heads(
        [userEvent("u1"), assistantEvent("a1"), compactionEvent("c1"), assistantEvent("a2")],
        [streamEvent("a2-message", "assistant")],
      ),
    ).toEqual(["a1-message"]);
  });

  it("never joins a prompt to the reply that follows it", () => {
    expect(
      heads([], [streamEvent("u1-message", "user"), streamEvent("a1-message", "assistant")]),
    ).toEqual([]);
  });
});
