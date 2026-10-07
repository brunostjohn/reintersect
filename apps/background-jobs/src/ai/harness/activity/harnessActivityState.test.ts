import type { TranscriptWriter } from "#ai/transcript/index";
import type { HarnessTaskKind, HarnessTasks, SubagentPart } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, HashMap, Option } from "effect";
import {
  attachSubagentConversation,
  findAgentTask,
  markTranscriptUnavailable,
  markTranscriptWritten,
  newTaskState,
  transcriptsBehind,
} from "./harnessActivityState";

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

const WRITER: TranscriptWriter = {
  step: () => Effect.void,
  seal: () => Effect.void,
  reopen: () => Effect.void,
};

const OPENED = { conversationId: "child-1", messageId: "message-1", startedAt: 1000 };

interface TaskWithOptions {
  readonly parts: ReadonlyArray<SubagentPart>;
  readonly revision: number;
  readonly kind?: HarnessTaskKind;
}

const taskWith = ({ parts, revision, kind = "Subagent" }: TaskWithOptions): HarnessTasks => {
  const task = newTaskState({
    toolCallId: "toolu_a",
    taskId: Option.none(),
    rowId: "task-1",
    kind,
    output: Option.none(),
  });

  return HashMap.make([
    "toolu_a",
    { ...task, transcript: { ...task.transcript, parts, revision } },
  ]);
};

const subagentOf = (tasks: HarnessTasks) =>
  Option.map(HashMap.get(tasks, "toolu_a"), ({ transcript, subagentConversation }) => ({
    parts: transcript.parts,
    written: Option.map(subagentConversation, ({ writtenRevision }) => writtenRevision),
  }));

const agentTask = (toolCallId: string, taskId: Option.Option<string>) =>
  newTaskState({
    toolCallId,
    taskId,
    rowId: `row-${toolCallId}`,
    kind: "Subagent",
    output: Option.none(),
  });

const rowOf = (tasks: HarnessTasks, lookup: Parameters<typeof findAgentTask>[1]) =>
  Option.map(findAgentTask(tasks, lookup), ({ rowId }) => rowId);

describe("findAgentTask", () => {
  it("finds a child by its thread before the call it came back under", () => {
    const tasks = HashMap.make(["wait-1", agentTask("wait-1", Option.some("thread-a"))]);

    expect(rowOf(tasks, { toolCallId: "wait-1", agentId: "thread-b" })).toStrictEqual(
      Option.none(),
    );
    expect(rowOf(tasks, { toolCallId: "wait-1", agentId: "thread-a" })).toStrictEqual(
      Option.some("row-wait-1"),
    );
  });

  it("falls back to the call for a task that has no agent yet", () => {
    const tasks = HashMap.make(["toolu_a", agentTask("toolu_a", Option.none())]);

    expect(rowOf(tasks, { toolCallId: "toolu_a", agentId: "task-a" })).toStrictEqual(
      Option.some("row-toolu_a"),
    );
  });
});

describe("transcriptsBehind", () => {
  it("lists subagents whose parts changed since their last write", () => {
    const tasks = taskWith({ parts: [called, first], revision: 2 });

    expect(transcriptsBehind(tasks).map(({ toolCallId }) => toolCallId)).toStrictEqual(["toolu_a"]);
  });

  it("skips a subagent whose conversation cannot be opened", () => {
    const unavailable = markTranscriptUnavailable("toolu_a")(
      taskWith({ parts: [first], revision: 1 }),
    );

    expect(transcriptsBehind(unavailable)).toStrictEqual([]);
  });

  it("skips subagents with nothing new and background commands", () => {
    expect(transcriptsBehind(taskWith({ parts: [], revision: 0 }))).toStrictEqual([]);
    expect(
      transcriptsBehind(taskWith({ parts: [first], revision: 1, kind: "BackgroundCommand" })),
    ).toStrictEqual([]);
  });
});

describe("attachSubagentConversation", () => {
  it("puts a continued subagent's stored parts before the ones this turn saw", () => {
    const tasks = attachSubagentConversation({
      toolCallId: "toolu_a",
      opened: { ...OPENED, storedParts: [called, first] },
      writer: WRITER,
    })(taskWith({ parts: [finished, later], revision: 2 }));

    expect(subagentOf(tasks)).toStrictEqual(
      Option.some({ parts: [finished, first, later], written: Option.some(0) }),
    );
    expect(transcriptsBehind(tasks)).toHaveLength(1);
  });
});

describe("markTranscriptWritten", () => {
  it("catches up to the revision it wrote and never moves back", () => {
    const attached = attachSubagentConversation({
      toolCallId: "toolu_a",
      opened: { ...OPENED, storedParts: [] },
      writer: WRITER,
    })(taskWith({ parts: [called, first], revision: 3 }));
    const written = markTranscriptWritten({ toolCallId: "toolu_a", revision: 3, sealed: false })(
      attached,
    );
    const stale = markTranscriptWritten({ toolCallId: "toolu_a", revision: 2, sealed: false })(
      written,
    );

    expect(subagentOf(stale)).toStrictEqual(
      Option.some({ parts: [called, first], written: Option.some(3) }),
    );
    expect(transcriptsBehind(stale)).toStrictEqual([]);
  });
});
