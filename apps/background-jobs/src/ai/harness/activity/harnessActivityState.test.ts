import type { HarnessTasks, SubagentPart } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { HashMap, Option } from "effect";
import { commitPartBatch, newTaskState, pendingPartBatches } from "./harnessActivityState";

const called: SubagentPart = {
  type: "tool-bash",
  toolCallId: "call-1",
  state: "input-available",
  input: { command: "ls" },
};
const finished: SubagentPart = {
  type: "tool-bash",
  toolCallId: "call-1",
  state: "output-available",
  input: { command: "ls" },
  output: "README.md",
};
const first: SubagentPart = { type: "text", text: "First.", state: "done" };
const later: SubagentPart = { type: "text", text: "Later.", state: "done" };

const withPending = (pending: ReadonlyArray<SubagentPart>): HarnessTasks => {
  const task = newTaskState({
    toolCallId: "toolu_a",
    taskId: Option.none(),
    rowId: "task-1",
    kind: "Subagent",
    output: Option.none(),
  });

  return HashMap.make(["toolu_a", { ...task, transcript: { ...task.transcript, pending } }]);
};

const transcriptOf = (tasks: HarnessTasks) =>
  Option.map(HashMap.get(tasks, "toolu_a"), ({ transcript }) => ({
    pending: transcript.pending,
    nextCursor: transcript.nextCursor,
  }));

describe("pendingPartBatches", () => {
  it("reads each task's pending parts at its next cursor without taking them", () => {
    const tasks = withPending([called, first]);

    expect(pendingPartBatches(tasks)).toStrictEqual([
      { toolCallId: "toolu_a", rowId: "task-1", cursor: 1, parts: [called, first] },
    ]);
    expect(transcriptOf(tasks)).toStrictEqual(
      Option.some({ pending: [called, first], nextCursor: 1 }),
    );
  });

  it("skips tasks with nothing pending", () => {
    expect(pendingPartBatches(withPending([]))).toStrictEqual([]);
  });
});

describe("commitPartBatch", () => {
  it("keeps parts that arrived or changed while the batch was being written", () => {
    const [batch] = pendingPartBatches(withPending([called, first]));

    if (batch === undefined) throw new Error("Expected a pending batch");

    const meanwhile = withPending([finished, first, later]);

    expect(transcriptOf(commitPartBatch(batch)(meanwhile))).toStrictEqual(
      Option.some({ pending: [finished, later], nextCursor: 2 }),
    );
  });
});
