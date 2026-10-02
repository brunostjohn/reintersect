import type { FoldBoundary, TranscriptFold, TranscriptPart, TranscriptStepFold } from "./types.ts";
import { describe, expect, it } from "vitest";
import {
  ASSISTANT_VARIANTS,
  HARNESS_CLAUDE_ACTIVITY_PARTS,
  HARNESS_CLAUDE_TURN_PARTS,
  HARNESS_CODEX_TURN_PARTS,
  HARNESS_PENDING_MULTI_SELECT_PART,
  pendingChoiceMessage,
  pendingConnectMessage,
} from "#agentFixtures/index";
import { assembleAssistantParts } from "./assemble.ts";
import { foldAssistantTranscript, foldStep } from "./fold.ts";
import { isChainPart } from "./parts.ts";
import { transcriptRows } from "./rows.ts";

const parts = (...values: unknown[]) => values as TranscriptPart[];

const outline = (transcript: TranscriptFold) =>
  transcript.segments.map(({ kind, anchor }) => `${kind}:${anchor}`);

const shownIn = (transcript: TranscriptFold, anchor: number) =>
  transcript.items
    .filter((item) => !item.hidden && item.segmentAnchor === anchor)
    .map(({ partIndex }) => partIndex);

const withoutDanglingChain = (transcript: TranscriptFold) => {
  const last = transcript.segments.at(-1);

  return last?.kind === "chain" && shownIn(transcript, last.anchor).length === 0
    ? transcript.segments.slice(0, -1)
    : transcript.segments;
};

const combine = (prefix: TranscriptFold, step: TranscriptStepFold) => {
  const updated = new Set(step.segments.map(({ anchor }) => anchor));

  return {
    segments: [...prefix.segments.filter(({ anchor }) => !updated.has(anchor)), ...step.segments],
    items: [...prefix.items, ...step.items],
    boundary: step.boundary,
  };
};

const VIEW_ASSET = { type: "tool-ViewAsset", state: "input-available", toolCallId: "view-1" };

const CONTIGUOUS_ACTIVITY = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "reasoning", state: "streaming", text: "**Planning**" },
  { type: "text", state: "streaming", text: "   " },
  { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
);

const REPEATED_CHANGE = {
  path: "src/index.ts",
  status: "modified",
  patch: "diff --git a/src/index.ts b/src/index.ts\n-old\n+new",
  binary: false,
  additions: 1,
  deletions: 1,
  beforeHash: "before",
  afterHash: "after",
};

const SECOND_CHANGE = {
  ...REPEATED_CHANGE,
  path: "src/other.ts",
  patch: "diff --git a/src/other.ts b/src/other.ts\n-old\n+new",
};

const UNHASHED_CHANGE = {
  path: "src/index.ts",
  status: "modified",
  patch:
    "diff --git a/src/index.ts b/src/index.ts\nindex 1111111..2222222 100644\n--- a/src/index.ts\n+++ b/src/index.ts\n@@ -1 +1 @@\n-old\n+new",
  binary: false,
  additions: 1,
  deletions: 1,
};

const REINDEXED_CHANGE = {
  ...UNHASHED_CHANGE,
  patch: UNHASHED_CHANGE.patch.replace("1111111..2222222", "3333333..4444444"),
};

const editFile = (toolCallId: string, changes: unknown[]) => ({
  type: "tool-EditFile",
  state: "output-available",
  toolCallId,
  output: { summary: "Edited files", changes },
});

const UPDATE_PATCH = "*** Begin Patch\n*** Update File: src/a.ts\n@@\n-a\n+b\n*** End Patch\n";

const applyPatch = (toolCallId: string, input: string, state = "output-available") => ({
  type: "tool-apply_patch",
  toolCallId,
  state,
  input,
  ...(state === "output-available" ? { output: "Exit code: 0\n" } : {}),
  providerExecuted: true,
});

const fileChange = (toolCallId: string, event: string, path: string) => ({
  type: "dynamic-tool",
  toolName: "fileChange",
  toolCallId,
  state: "output-available",
  input: { event, path },
  output: { event, path },
  providerExecuted: true,
});

const GOLDEN = {
  stepMarker: parts({ type: "step-start", startedAt: 1000 }),
  memoryTools: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "tool-SearchMemories", state: "output-available", toolCallId: "search-1" },
    { type: "tool-Remember", state: "output-available", toolCallId: "remember-1" },
    { type: "tool-Forget", state: "output-available", toolCallId: "forget-1" },
    { type: "tool-ExploreRelations", state: "output-available", toolCallId: "relations-1" },
  ),
  attachmentView: parts({ type: "step-start", startedAt: 1000 }, VIEW_ASSET),
  contiguousActivity: CONTIGUOUS_ACTIVITY,
  contiguousActivityGrown: parts(...CONTIGUOUS_ACTIVITY, {
    type: "tool-ConnectorWorkbench",
    state: "input-streaming",
    toolCallId: "workbench-1",
  }),
  repositoryWork: parts(
    { type: "tool-ListRepositories", state: "output-available", toolCallId: "repos", output: {} },
    { type: "tool-OpenRepository", state: "output-available", toolCallId: "open", output: {} },
    {
      type: "tool-ReadFile",
      state: "output-available",
      toolCallId: "read",
      input: { path: "src/index.ts" },
      output: {},
    },
    {
      type: "tool-RunCommand",
      state: "input-available",
      toolCallId: "command",
      input: { command: "pnpm test" },
    },
    {
      type: "tool-CheckCommand",
      state: "output-available",
      toolCallId: "check",
      input: { commandId: "command-1" },
      output: {},
    },
  ),
  cumulativeDiffs: parts(
    editFile("edit-1", [REPEATED_CHANGE]),
    editFile("edit-2", [REPEATED_CHANGE, SECOND_CHANGE]),
    editFile("edit-3", [REPEATED_CHANGE, SECOND_CHANGE]),
  ),
  patchMetadata: parts(
    editFile("edit-1", [UNHASHED_CHANGE]),
    {
      type: "tool-GitDiff",
      state: "output-available",
      toolCallId: "diff-1",
      output: { summary: "+1 -1", changes: [REINDEXED_CHANGE] },
    },
    editFile("edit-2", [REINDEXED_CHANGE]),
  ),
  laterStepTimestamp: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "step-start", startedAt: 4000 },
    { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
  ),
  stepSpans: parts(
    { type: "step-start" },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "step-start" },
    { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
    { type: "text", state: "done", text: "Found it." },
    { type: "step-start" },
    { type: "tool-ConnectorWorkbench", state: "input-streaming", toolCallId: "wb-1" },
  ),
  plainAnswer: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "text", state: "done", text: "Straight to the answer." },
  ),
  undrawnThought: parts(
    { type: "step-start" },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "reasoning", state: "done", text: "" },
  ),
  errorAfterText: parts(
    { type: "step-start" },
    { type: "text", state: "done", text: "Working on it." },
    {
      type: "data-agentError",
      id: "agent-error",
      data: { kind: "provider-overloaded", phase: "failed", retryable: true },
    },
  ),
  errorAfterChain: parts(
    { type: "reasoning", state: "done", text: "**Planning**" },
    {
      type: "data-agentError",
      id: "agent-error",
      data: { kind: "provider-usage-limit", phase: "failed", retryable: false },
    },
  ),
  beforeStepMarker: parts({ type: "reasoning", state: "done", text: "**Planning**" }),
  textThenNextStep: parts(
    {
      type: "tool-SearchConnectorTools",
      state: "output-available",
      toolCallId: "search-1",
      input: { queries: [{ use_case: "find a calendar" }] },
      output: {},
    },
    { type: "text", state: "done", text: "I found one." },
    { type: "step-start" },
    { type: "tool-ConnectorWorkbench", state: "input-streaming", toolCallId: "workbench-1" },
  ),
  progressUpdate: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    {
      type: "tool-ReportProgress",
      state: "output-available",
      toolCallId: "up-1",
      input: { update: "Linear has no Platform team." },
      output: { acknowledged: true },
    },
    { type: "reasoning", state: "done", text: "**Regrouping**" },
  ),
  wordlessUpdate: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "tool-ReportProgress", state: "input-streaming", toolCallId: "up-1", input: {} },
    { type: "reasoning", state: "done", text: "**Still planning**" },
  ),
  outcome: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "text", state: "done", text: "Here is what I did." },
    {
      type: "tool-TaskComplete",
      state: "output-available",
      toolCallId: "done-1",
      input: { summary: "Filed three Linear issues." },
      output: { acknowledged: true },
    },
  ),
  halfStreamedOutcome: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "text", state: "done", text: "Here is what I did." },
    {
      type: "tool-TaskComplete",
      state: "input-streaming",
      toolCallId: "done-1",
      input: { summary: "Fixed the bu" },
    },
  ),
  trailingActivity: parts(
    { type: "step-start" },
    { type: "reasoning", state: "done", text: "**Planning**" },
  ),
  headinglessThoughts: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "First thought.", startedAt: 1000, finishedAt: 3000 },
    { type: "reasoning", state: "streaming", text: "Second thought.", startedAt: 3200 },
  ),
  settlingThoughts: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "First thought.", startedAt: 1000, finishedAt: 3000 },
    { type: "reasoning", state: "done", text: "", startedAt: 3000, finishedAt: 3000 },
    { type: "reasoning", state: "done", text: "Third thought.", startedAt: 3200, finishedAt: 9000 },
  ),
  emptyStreamingTail: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "First thought.", startedAt: 1000, finishedAt: 3000 },
    { type: "reasoning", state: "streaming", text: "", startedAt: 3200 },
  ),
  whitespaceThought: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "\n" },
  ),
  codexHeadings: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**\nFirst body." },
    { type: "reasoning", state: "done", text: "**Regrouping**\nSecond body." },
  ),
  codexEmptyOpener: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**\n\nFirst body." },
    { type: "reasoning", state: "streaming", text: "", startedAt: 3200 },
  ),
  headingAfterProse: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "First thought." },
    { type: "reasoning", state: "done", text: "**Planning**" },
  ),
  thoughtsAroundTool: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "First thought." },
    {
      type: "tool-SetTodos",
      state: "output-available",
      toolCallId: "todos-1",
      input: { todos: [] },
    },
    { type: "reasoning", state: "done", text: "Second thought." },
  ),
  resumedPlaceholder: parts({ type: "step-start", startedAt: 4000 }),
  trailingThoughtStreaming: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "text", state: "done", text: "Here is the plan." },
    { type: "step-start", startedAt: 4000 },
    { type: "reasoning", state: "streaming", text: "" },
  ),
  trailingThoughtSettled: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "text", state: "done", text: "Here is the plan." },
    { type: "step-start", startedAt: 4000 },
    { type: "reasoning", state: "done", text: "" },
  ),
  laterOpenerStreaming: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "text", state: "done", text: "Here is the plan." },
    { type: "reasoning", state: "streaming", text: "" },
    { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
  ),
  laterOpenerSettled: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "text", state: "done", text: "Here is the plan." },
    { type: "reasoning", state: "done", text: "" },
    { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
  ),
  replyStarting: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "text", state: "streaming", text: "" },
  ),
  replyGrowing: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "text", state: "streaming", text: "Here" },
  ),
  secondReplyStarting: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "text", state: "done", text: "Here is the plan." },
    { type: "step-start", startedAt: 4000 },
    { type: "reasoning", state: "done", text: "**Checking**" },
    { type: "text", state: "streaming", text: "" },
  ),
  secondReplyGrowing: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "text", state: "done", text: "Here is the plan." },
    { type: "step-start", startedAt: 4000 },
    { type: "reasoning", state: "done", text: "**Checking**" },
    { type: "text", state: "streaming", text: "Done" },
  ),
  hiddenToolsAfterText: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "text", state: "done", text: "Checking the build." },
    { type: "tool-CheckCommand", state: "output-available", toolCallId: "check", output: {} },
    { type: "tool-ReadCommandOutput", state: "output-available", toolCallId: "read", output: {} },
    { type: "step-start", startedAt: 4000 },
    {
      type: "tool-ReadFile",
      state: "input-available",
      toolCallId: "file",
      input: { path: "src/index.ts" },
    },
  ),
  codexCoverage: parts(
    { type: "step-start", startedAt: 1000 },
    fileChange("early", "modify", "src/a.ts"),
    applyPatch("patch-1", UPDATE_PATCH),
    fileChange("covered", "modify", "/reintersect/sandbox/src/a.ts"),
    fileChange("other-file", "modify", "src/b.ts"),
    fileChange("other-event", "delete", "src/a.ts"),
    applyPatch("patch-2", UPDATE_PATCH),
    fileChange("covered-again", "modify", "./src/a.ts"),
  ),
  streamingPatch: parts(
    { type: "step-start", startedAt: 1000 },
    applyPatch("patch-1", "*** Begin Patch\n*** Update File: src/a.t", "input-streaming"),
    fileChange("change", "modify", "src/a.t"),
  ),
  harnessOnly: parts(
    { type: "step-start", startedAt: 1000 },
    {
      type: "tool-bash",
      state: "output-available",
      toolCallId: "bash-1",
      input: { command: "pnpm test" },
      output: { exitCode: 0, output: "", status: "completed" },
      providerExecuted: true,
    },
  ),
  quietOnly: parts(
    { type: "step-start", startedAt: 1000 },
    {
      type: "tool-ToolSearch",
      state: "output-available",
      toolCallId: "search-1",
      input: { query: "select:WebFetch" },
      output: { matches: ["WebFetch"] },
      providerExecuted: true,
    },
  ),
  harnessTodos: parts(
    { type: "step-start", startedAt: 1000 },
    {
      type: "tool-TaskCreate",
      state: "output-available",
      toolCallId: "task-create",
      input: { subject: "Add jitter" },
      output: { task: { id: "1", subject: "Add jitter" } },
      providerExecuted: true,
    },
    {
      type: "tool-TaskList",
      state: "output-available",
      toolCallId: "task-list",
      input: {},
      output: { tasks: [{ subject: "Add jitter", status: "in_progress" }] },
      providerExecuted: true,
    },
    {
      type: "tool-TaskUpdate",
      state: "input-available",
      toolCallId: "task-update",
      input: { taskId: "1", status: "completed" },
      providerExecuted: true,
    },
    {
      type: "tool-update_plan",
      state: "input-streaming",
      toolCallId: "plan-streaming",
      input: { plan: [{ step: "Read" }] },
      providerExecuted: true,
    },
    {
      type: "tool-update_plan",
      state: "input-available",
      toolCallId: "plan-ready",
      input: { plan: [{ step: "Read the parser", status: "in_progress" }] },
      providerExecuted: true,
    },
    {
      type: "tool-update_plan",
      state: "output-available",
      toolCallId: "plan-unreadable",
      input: { steps: [] },
      output: "Plan updated",
      providerExecuted: true,
    },
  ),
};

describe("foldAssistantTranscript", () => {
  it("opens a chain on the step marker so the header exists before any activity", () => {
    const transcript = foldAssistantTranscript(GOLDEN.stepMarker);

    expect(transcript.segments).toStrictEqual([
      {
        kind: "chain",
        anchor: 0,
        complete: false,
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 0,
      },
    ]);
    expect(transcript.items).toStrictEqual([
      { partIndex: 0, stepIndex: 0, segmentAnchor: 0, hidden: true, part: GOLDEN.stepMarker[0] },
    ]);
    expect(transcript.stepCount).toBe(1);
    expect(transcript.partCount).toBe(1);
  });

  it("leaves the chain empty for every memory tool, so memory never shows up in a transcript", () => {
    const transcript = foldAssistantTranscript(GOLDEN.memoryTools);

    expect(transcript.segments).toStrictEqual([
      {
        kind: "chain",
        anchor: 0,
        complete: false,
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 0,
      },
    ]);
    expect(transcript.items.map(({ hidden }) => hidden)).toStrictEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(withoutDanglingChain(transcript)).toStrictEqual([]);
  });

  it("keeps an attachment view in the chain", () => {
    const transcript = foldAssistantTranscript(GOLDEN.attachmentView);

    expect(isChainPart(parts(VIEW_ASSET)[0])).toBe(true);
    expect(outline(transcript)).toStrictEqual(["chain:0"]);
    expect(shownIn(transcript, 0)).toStrictEqual([1]);
    expect(transcript.items[1]?.part).toBe(GOLDEN.attachmentView[1]);
  });

  it("groups contiguous activity under the first part's anchor as it grows", () => {
    const initial = foldAssistantTranscript(GOLDEN.contiguousActivity);
    const grown = foldAssistantTranscript(GOLDEN.contiguousActivityGrown);

    expect(initial.segments).toStrictEqual([
      {
        kind: "chain",
        anchor: 0,
        complete: false,
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 0,
      },
    ]);
    expect(shownIn(initial, 0)).toStrictEqual([1, 3]);
    expect(initial.items[2]).toMatchObject({ partIndex: 2, hidden: true, segmentAnchor: 0 });
    expect(outline(grown)).toStrictEqual(["chain:0"]);
    expect(shownIn(grown, 0)).toStrictEqual([1, 3, 4]);
  });

  it("shows repository cloning and coding work while hiding infrastructure calls", () => {
    const transcript = foldAssistantTranscript(GOLDEN.repositoryWork);

    expect(outline(transcript)).toStrictEqual(["chain:0"]);
    expect(shownIn(transcript, 0)).toStrictEqual([1, 2, 3]);
    expect(
      transcript.items.filter(({ hidden }) => hidden).map(({ partIndex }) => partIndex),
    ).toEqual([0, 4]);
  });

  it("renders each exact file change once when later tools return cumulative diffs", () => {
    const transcript = foldAssistantTranscript(GOLDEN.cumulativeDiffs);
    const [first, second, third] = transcript.items;

    expect(outline(transcript)).toStrictEqual(["chain:0"]);
    expect(shownIn(transcript, 0)).toStrictEqual([0, 1]);
    expect(first?.part).toMatchObject({ output: { changes: [{ path: "src/index.ts" }] } });
    expect(first).not.toHaveProperty("displayPart");
    expect(second?.part).toBe(GOLDEN.cumulativeDiffs[1]);
    expect(second?.displayPart).toMatchObject({
      toolCallId: "edit-2",
      output: { summary: "Edited files", changes: [{ path: "src/other.ts" }] },
    });
    expect(third).toMatchObject({ hidden: true, part: GOLDEN.cumulativeDiffs[2] });
    expect(third).not.toHaveProperty("displayPart");
  });

  it("deduplicates the same edit when only Git patch metadata changes", () => {
    const transcript = foldAssistantTranscript(GOLDEN.patchMetadata);

    expect(shownIn(transcript, 0)).toStrictEqual([0, 1]);
    expect(transcript.items[2]).toMatchObject({ partIndex: 2, hidden: true });
    expect(transcript.boundary.fileChangeFingerprints).toHaveLength(1);
  });

  it("keeps the opening timestamp when later steps extend the same chain", () => {
    expect(foldAssistantTranscript(GOLDEN.laterStepTimestamp).segments).toStrictEqual([
      {
        kind: "chain",
        anchor: 0,
        complete: false,
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 1,
      },
    ]);
  });

  it("maps each chain onto the model steps it spans", () => {
    const transcript = foldAssistantTranscript(GOLDEN.stepSpans);

    expect(
      transcript.segments.map((segment) =>
        segment.kind === "chain" ? [segment.firstStepIndex, segment.lastStepIndex] : segment.kind,
      ),
    ).toStrictEqual([[0, 1], "text", [2, 2]]);
    expect(outline(transcript)).toStrictEqual(["chain:0", "text:4", "chain:5"]);
  });

  it("leaves an empty chain ahead of text so a plain answer still reports its duration", () => {
    const transcript = foldAssistantTranscript(GOLDEN.plainAnswer);

    expect(transcript.segments).toStrictEqual([
      {
        kind: "chain",
        anchor: 0,
        complete: true,
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 0,
      },
      {
        kind: "text",
        anchor: 1,
        complete: true,
        firstStepIndex: 0,
        lastStepIndex: 0,
        part: GOLDEN.plainAnswer[1],
      },
    ]);
    expect(shownIn(transcript, 0)).toStrictEqual([]);
  });

  it("hides a reasoning part the renderer would not draw, so it can never be the last row", () => {
    const transcript = foldAssistantTranscript(GOLDEN.undrawnThought);

    expect(outline(transcript)).toStrictEqual(["chain:0"]);
    expect(shownIn(transcript, 0)).toStrictEqual([1]);
    expect(transcript.items[2]).toMatchObject({ partIndex: 2, hidden: true, segmentAnchor: 0 });
  });

  it("surfaces an agent error as its own segment rather than dropping it", () => {
    expect(outline(foldAssistantTranscript(GOLDEN.errorAfterText))).toStrictEqual([
      "chain:0",
      "text:1",
      "error:2",
    ]);
  });

  it("keeps an error out of the chain it follows, so it is not collapsed away", () => {
    const transcript = foldAssistantTranscript(GOLDEN.errorAfterChain);

    expect(outline(transcript)).toStrictEqual(["chain:0", "error:1"]);
    expect(transcript.segments[0]).toMatchObject({ complete: true });
    expect(transcript.segments[1]).toMatchObject({ part: GOLDEN.errorAfterChain[1] });
  });

  it("attributes activity that arrives before any step marker to the first step", () => {
    const transcript = foldAssistantTranscript(GOLDEN.beforeStepMarker);

    expect(transcript.segments).toStrictEqual([
      { kind: "chain", anchor: 0, complete: false, firstStepIndex: 0, lastStepIndex: 0 },
    ]);
    expect(transcript.stepCount).toBe(0);
  });

  it("ends a chain at visible text and starts the next step in a new chain", () => {
    expect(outline(foldAssistantTranscript(GOLDEN.textThenNextStep))).toStrictEqual([
      "chain:0",
      "text:1",
      "chain:2",
    ]);
  });
});

describe("dangling chains", () => {
  it("leaves a trailing empty chain for the caller to drop", () => {
    const transcript = foldAssistantTranscript(GOLDEN.stepMarker);

    expect(outline(transcript)).toStrictEqual(["chain:0"]);
    expect(withoutDanglingChain(transcript)).toStrictEqual([]);
  });

  it("breaks the reasoning chain where the agent speaks mid-turn", () => {
    const transcript = foldAssistantTranscript(GOLDEN.progressUpdate);

    expect(
      transcript.segments.map(({ kind, anchor, complete }) => ({ kind, anchor, complete })),
    ).toEqual([
      { kind: "chain", anchor: 0, complete: true },
      { kind: "update", anchor: 2, complete: true },
      { kind: "chain", anchor: 3, complete: false },
    ]);
  });

  it("ignores an update that has no words yet", () => {
    const transcript = foldAssistantTranscript(GOLDEN.wordlessUpdate);

    expect(outline(transcript)).toStrictEqual(["chain:0"]);
    expect(shownIn(transcript, 0)).toStrictEqual([1, 3]);
    expect(transcript.items[2]).toMatchObject({ partIndex: 2, hidden: true });
  });

  it("closes the turn with the outcome under the written reply", () => {
    expect(outline(foldAssistantTranscript(GOLDEN.outcome))).toStrictEqual([
      "chain:0",
      "text:2",
      "outcome:3",
    ]);
  });

  it("keeps a half-streamed outcome out of the outline until its arguments are complete", () => {
    const transcript = foldAssistantTranscript(GOLDEN.halfStreamedOutcome);

    expect(outline(transcript)).toStrictEqual(["chain:0", "text:2"]);
    expect(transcript.items.at(-1)).toMatchObject({ partIndex: 3, hidden: true, segmentAnchor: 3 });
  });

  it("keeps an empty chain that precedes an answer", () => {
    expect(
      withoutDanglingChain(foldAssistantTranscript(GOLDEN.plainAnswer)).map(({ kind }) => kind),
    ).toStrictEqual(["chain", "text"]);
  });

  it("keeps a trailing chain that has activity in it", () => {
    expect(withoutDanglingChain(foldAssistantTranscript(GOLDEN.trailingActivity))).toHaveLength(1);
  });
});

describe("reasoning items", () => {
  it("keeps adjacent headingless thoughts as separate items for the renderer to merge", () => {
    const transcript = foldAssistantTranscript(GOLDEN.headinglessThoughts);

    expect(shownIn(transcript, 0)).toStrictEqual([1, 2]);
    expect(transcript.items.map(({ part }) => part)).toStrictEqual(GOLDEN.headinglessThoughts);
  });

  it("hides an empty settled thought between two others", () => {
    const transcript = foldAssistantTranscript(GOLDEN.settlingThoughts);

    expect(shownIn(transcript, 0)).toStrictEqual([1, 3]);
    expect(transcript.items[2]).toMatchObject({ partIndex: 2, hidden: true });
  });

  it("shows an empty streaming tail", () => {
    expect(shownIn(foldAssistantTranscript(GOLDEN.emptyStreamingTail), 0)).toStrictEqual([1, 2]);
  });

  it("hides a settled thought that is only whitespace", () => {
    const transcript = foldAssistantTranscript(GOLDEN.whitespaceThought);

    expect(shownIn(transcript, 0)).toStrictEqual([]);
    expect(transcript.items[1]).toMatchObject({ partIndex: 1, hidden: true });
  });

  it("keeps Codex heading summaries as separate items", () => {
    expect(shownIn(foldAssistantTranscript(GOLDEN.codexHeadings), 0)).toStrictEqual([1, 2]);
  });

  it("keeps the empty part Codex opens as its own item", () => {
    expect(shownIn(foldAssistantTranscript(GOLDEN.codexEmptyOpener), 0)).toStrictEqual([1, 2]);
  });

  it("keeps a heading that follows plain prose as its own item", () => {
    expect(shownIn(foldAssistantTranscript(GOLDEN.headingAfterProse), 0)).toStrictEqual([1, 2]);
  });

  it("keeps thoughts apart when a visible tool call sits between them", () => {
    expect(shownIn(foldAssistantTranscript(GOLDEN.thoughtsAroundTool), 0)).toStrictEqual([1, 2, 3]);
  });
});

describe("chain anchors", () => {
  it("anchors the working chain at 0 over the placeholder, emptied and resumed frames", () => {
    const frames = [GOLDEN.stepMarker, parts(), GOLDEN.resumedPlaceholder];

    expect(frames.map((frame) => outline(foldAssistantTranscript(frame)))).toStrictEqual([
      ["chain:0"],
      [],
      ["chain:0"],
    ]);
  });

  it("keeps every anchor when a trailing thought streams empty and then settles empty", () => {
    const streaming = foldAssistantTranscript(GOLDEN.trailingThoughtStreaming);
    const settled = foldAssistantTranscript(GOLDEN.trailingThoughtSettled);

    expect(outline(streaming)).toStrictEqual(["chain:0", "text:2", "chain:3"]);
    expect(outline(settled)).toStrictEqual(outline(streaming));
    expect(shownIn(streaming, 3)).toStrictEqual([4]);
    expect(shownIn(settled, 3)).toStrictEqual([]);
  });

  it("anchors a chain at the first non-closer even when a later part opens it", () => {
    const streaming = foldAssistantTranscript(GOLDEN.laterOpenerStreaming);
    const settled = foldAssistantTranscript(GOLDEN.laterOpenerSettled);

    expect(outline(streaming)).toStrictEqual(["chain:0", "text:2", "chain:3"]);
    expect(outline(settled)).toStrictEqual(outline(streaming));
    expect(shownIn(streaming, 3)).toStrictEqual([3, 4]);
    expect(shownIn(settled, 3)).toStrictEqual([4]);
    expect(settled.items[2]).toMatchObject({ partIndex: 3, hidden: true, segmentAnchor: 3 });
  });

  it("never changes the kind of an existing anchor while a reply grows from empty", () => {
    const frames = [
      GOLDEN.replyStarting,
      GOLDEN.replyGrowing,
      GOLDEN.secondReplyStarting,
      GOLDEN.secondReplyGrowing,
    ].map((frame) => outline(foldAssistantTranscript(frame)));

    expect(frames).toStrictEqual([
      ["chain:0"],
      ["chain:0", "text:2"],
      ["chain:0", "text:2", "chain:3"],
      ["chain:0", "text:2", "chain:3", "text:5"],
    ]);
    frames.slice(1).forEach((later, index) => {
      expect(later).toEqual(expect.arrayContaining(frames[index]));
    });
  });

  it("anchors the chain at hidden coding tools between a closer and the next opener", () => {
    const transcript = foldAssistantTranscript(GOLDEN.hiddenToolsAfterText);

    expect(outline(transcript)).toStrictEqual(["chain:0", "text:1", "chain:2"]);
    expect(transcript.segments[2]).toStrictEqual({
      kind: "chain",
      anchor: 2,
      complete: false,
      startedAt: 4000,
      firstStepIndex: 1,
      lastStepIndex: 1,
    });
    expect(
      transcript.items.map(({ partIndex, hidden, segmentAnchor }) => [
        partIndex,
        hidden,
        segmentAnchor,
      ]),
    ).toStrictEqual([
      [0, true, 0],
      [2, true, 2],
      [3, true, 2],
      [4, true, 2],
      [5, false, 2],
    ]);
  });
});

describe("foldStep", () => {
  it("claims hidden parts from the previous step for the chain the next step opens", () => {
    const prefix = foldAssistantTranscript(GOLDEN.hiddenToolsAfterText.slice(0, 4));
    const step = foldStep({
      boundary: prefix.boundary,
      parts: GOLDEN.hiddenToolsAfterText.slice(4),
    });

    expect(outline(prefix)).toStrictEqual(["chain:0", "text:1"]);
    expect(prefix.boundary).toMatchObject({ partCount: 4, spanAnchor: 2, openChain: null });
    expect(prefix.items.map(({ segmentAnchor }) => segmentAnchor)).toStrictEqual([0, 2, 2]);
    expect(step.segments).toStrictEqual([
      {
        kind: "chain",
        anchor: 2,
        complete: false,
        startedAt: 4000,
        firstStepIndex: 1,
        lastStepIndex: 1,
      },
    ]);
    expect(step.items.map(({ partIndex }) => partIndex)).toStrictEqual([4, 5]);
  });

  it("re-emits the open chain when the next step extends it", () => {
    const prefix = foldAssistantTranscript(GOLDEN.laterStepTimestamp.slice(0, 2));
    const step = foldStep({ boundary: prefix.boundary, parts: GOLDEN.laterStepTimestamp.slice(2) });

    expect(prefix.boundary.openChain).toStrictEqual(prefix.segments[0]);
    expect(step.segments).toStrictEqual([
      {
        kind: "chain",
        anchor: 0,
        complete: false,
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 1,
      },
    ]);
  });

  it("completes the open chain when the continuation starts with a closer", () => {
    const prefix = foldAssistantTranscript(GOLDEN.trailingActivity);
    const step = foldStep({
      boundary: prefix.boundary,
      parts: parts({ type: "text", state: "done", text: "Done." }),
    });

    expect(outline(prefix)).toStrictEqual(["chain:0"]);
    expect(step.segments.map(({ kind, anchor, complete }) => ({ kind, anchor, complete }))).toEqual(
      [
        { kind: "chain", anchor: 0, complete: true },
        { kind: "text", anchor: 2, complete: true },
      ],
    );
    expect(step.boundary).toMatchObject({ partCount: 3, spanAnchor: 3, openChain: null });
  });

  it("returns nothing and keeps the boundary for an empty continuation", () => {
    const prefix = foldAssistantTranscript(GOLDEN.trailingActivity);

    expect(foldStep({ boundary: prefix.boundary, parts: [] })).toStrictEqual({
      segments: [],
      items: [],
      boundary: prefix.boundary,
    });
  });

  it("carries file change fingerprints across the boundary", () => {
    const prefix = foldAssistantTranscript(GOLDEN.cumulativeDiffs.slice(0, 1));
    const step = foldStep({ boundary: prefix.boundary, parts: GOLDEN.cumulativeDiffs.slice(1) });

    expect(step.items.map(({ partIndex, hidden }) => [partIndex, hidden])).toStrictEqual([
      [1, false],
      [2, true],
    ]);
    expect(step.items[0]?.displayPart).toMatchObject({
      output: { changes: [{ path: "src/other.ts" }] },
    });
  });
});

describe("harness parts", () => {
  const hiddenToolCalls = (messageParts: readonly TranscriptPart[]) =>
    foldAssistantTranscript(messageParts).items.flatMap(({ hidden, part }) =>
      hidden && "toolCallId" in part ? [part.toolCallId] : [],
    );

  it("shows every Claude Code step except the tool search", () => {
    expect(hiddenToolCalls(HARNESS_CLAUDE_TURN_PARTS)).toStrictEqual([
      "toolu_01As46UsAjSoVvp66SFAzzvr",
    ]);
  });

  it("shows every Codex step and hides only the file notices its patches already showed", () => {
    expect(hiddenToolCalls(HARNESS_CODEX_TURN_PARTS)).toStrictEqual([
      "harness-file-change-1ceBXabnVr2VAhVw",
      "harness-file-change-QOrupEC47KuKtiAp",
    ]);
    expect(
      foldAssistantTranscript(HARNESS_CODEX_TURN_PARTS).boundary.fileChangeFingerprints,
    ).toStrictEqual(["patch:create:spike-notes.md", "patch:modify:spike-notes.md"]);
  });

  it("shows the background command and subagent but not the read of its own output", () => {
    expect(hiddenToolCalls(HARNESS_CLAUDE_ACTIVITY_PARTS)).toStrictEqual([
      "toolu_01KTAGM8ZRqWjYTyVGSXHR96",
    ]);
  });

  it("shows a pending multi-select question in the chain", () => {
    const transcript = foldAssistantTranscript(
      parts({ type: "step-start", startedAt: 1000 }, HARNESS_PENDING_MULTI_SELECT_PART),
    );

    expect(outline(transcript)).toStrictEqual(["chain:0"]);
    expect(shownIn(transcript, 0)).toStrictEqual([1]);
  });

  it("hides a file notice only after a patch that covers its event and file", () => {
    const transcript = foldAssistantTranscript(GOLDEN.codexCoverage);

    expect(shownIn(transcript, 0)).toStrictEqual([1, 2, 4, 5, 6]);
    expect(transcript.items[3]).toMatchObject({ partIndex: 3, hidden: true });
    expect(transcript.items[7]).toMatchObject({ partIndex: 7, hidden: true });
    expect(transcript.items[3]).not.toHaveProperty("displayPart");
    expect(transcript.boundary.fileChangeFingerprints).toStrictEqual(["patch:modify:src/a.ts"]);
  });

  it("carries patch coverage across the fold boundary", () => {
    const prefix = foldAssistantTranscript(GOLDEN.codexCoverage.slice(0, 3));
    const step = foldStep({ boundary: prefix.boundary, parts: GOLDEN.codexCoverage.slice(3) });

    expect(step.items.map(({ partIndex, hidden }) => [partIndex, hidden])).toStrictEqual([
      [3, true],
      [4, false],
      [5, false],
      [6, false],
      [7, true],
    ]);
  });

  it("takes no coverage from a patch whose input is still streaming", () => {
    const transcript = foldAssistantTranscript(GOLDEN.streamingPatch);

    expect(shownIn(transcript, 0)).toStrictEqual([1, 2]);
    expect(transcript.boundary.fileChangeFingerprints).toStrictEqual([]);
  });

  it("keeps a harness-only chain when the reply settles, but not a quiet one", () => {
    const settledKinds = (messageParts: readonly TranscriptPart[]) =>
      transcriptRows({
        conversationId: "conversation",
        parentEvent: { id: "parent", sortPath: "parent" },
        message: { id: "message", parts: messageParts },
        settled: true,
      }).segments.map(({ kind, anchor }) => `${kind}:${anchor}`);

    expect(settledKinds(GOLDEN.harnessOnly)).toStrictEqual(["chain:0", "footer:2147483647"]);
    expect(settledKinds(HARNESS_CLAUDE_ACTIVITY_PARTS)).toStrictEqual([
      "chain:0",
      "footer:2147483647",
    ]);
    expect(settledKinds(GOLDEN.quietOnly)).toStrictEqual(["footer:2147483647"]);
  });

  it("shows task tools only as a task list and plans once they have one or settle", () => {
    const transcript = foldAssistantTranscript(GOLDEN.harnessTodos);

    expect(outline(transcript)).toStrictEqual(["chain:0"]);
    expect(shownIn(transcript, 0)).toStrictEqual([2, 5, 6]);
  });

  it("shows a task tool once its task list settles", () => {
    const pending = foldAssistantTranscript(
      parts(
        { type: "step-start" },
        { type: "tool-TaskList", state: "input-available", toolCallId: "list", input: {} },
      ),
    );
    const settled = foldAssistantTranscript(
      parts(
        { type: "step-start" },
        {
          type: "tool-TaskList",
          state: "output-available",
          toolCallId: "list",
          input: {},
          output: { tasks: [] },
        },
      ),
    );

    expect(shownIn(pending, 0)).toStrictEqual([]);
    expect(shownIn(settled, 0)).toStrictEqual([1]);
  });
});

const FIXTURE_CASES = [
  ...ASSISTANT_VARIANTS.map(({ name, message }) => ({ name, parts: parts(...message.parts) })),
  { name: "pendingChoice", parts: parts(...pendingChoiceMessage().parts) },
  { name: "pendingConnect", parts: parts(...pendingConnectMessage().parts) },
];

const HARNESS_CASES = [
  { name: "harness.claudeTurn", parts: parts(...HARNESS_CLAUDE_TURN_PARTS) },
  { name: "harness.codexTurn", parts: parts(...HARNESS_CODEX_TURN_PARTS) },
  { name: "harness.claudeActivity", parts: parts(...HARNESS_CLAUDE_ACTIVITY_PARTS) },
  {
    name: "harness.pendingMultiSelect",
    parts: parts({ type: "step-start" }, HARNESS_PENDING_MULTI_SELECT_PART),
  },
];

const CASES = [
  ...Object.entries(GOLDEN).map(([name, messageParts]) => ({ name, parts: messageParts })),
  ...FIXTURE_CASES,
  ...HARNESS_CASES,
];

describe("agent kitchen-sink fixtures", () => {
  it("leaves only the two variants designed to render nothing without anything to draw", () => {
    const silent = FIXTURE_CASES.filter(
      ({ parts: messageParts }) =>
        withoutDanglingChain(foldAssistantTranscript(messageParts)).length === 0,
    ).map(({ name }) => name);

    expect(silent).toStrictEqual(["segments.whitespaceOnlyText", "segments.inertPartsOnly"]);
  });

  it("covers every segment kind the renderer knows about", () => {
    const kinds = new Set(
      FIXTURE_CASES.flatMap(({ parts: messageParts }) =>
        foldAssistantTranscript(messageParts).segments.map(({ kind }) => kind),
      ),
    );

    expect([...kinds].sort()).toStrictEqual(["chain", "error", "text"]);
  });
});

describe("transcript invariants", () => {
  it.each(CASES)("covers every part of $name exactly once", ({ parts: messageParts }) => {
    const transcript = foldAssistantTranscript(messageParts);
    const covered = [
      ...transcript.segments.flatMap((segment) =>
        segment.kind === "chain" ? [] : [segment.anchor],
      ),
      ...transcript.items.map(({ partIndex }) => partIndex),
    ].sort((left, right) => left - right);

    expect(covered).toStrictEqual(messageParts.map((_part, index) => index));
  });

  it.each(CASES)("orders $name's segments by unique anchor", ({ parts: messageParts }) => {
    const anchors = foldAssistantTranscript(messageParts).segments.map(({ anchor }) => anchor);

    expect(anchors).toStrictEqual([...new Set(anchors)].sort((left, right) => left - right));
  });

  it.each(CASES)("files every shown item of $name under a chain", ({ parts: messageParts }) => {
    const transcript = foldAssistantTranscript(messageParts);
    const chains = new Set(
      transcript.segments.filter(({ kind }) => kind === "chain").map(({ anchor }) => anchor),
    );

    expect(
      transcript.items.filter(
        ({ hidden, segmentAnchor }) => !(hidden || chains.has(segmentAnchor)),
      ),
    ).toStrictEqual([]);
  });

  it.each(CASES)("reassembles $name to the original parts", ({ parts: messageParts }) => {
    expect(assembleAssistantParts(foldAssistantTranscript(messageParts))).toStrictEqual(
      messageParts,
    );
  });

  it.each(CASES)("keeps the $name boundary plain data", ({ parts: messageParts }) => {
    const { boundary } = foldAssistantTranscript(messageParts);

    expect(JSON.parse(JSON.stringify(boundary))).toStrictEqual(boundary);
  });

  it.each(CASES)("folds $name identically when split at any part", ({ parts: messageParts }) => {
    const whole = foldAssistantTranscript(messageParts);
    const splits = Array.from({ length: messageParts.length + 1 }, (_unused, split) => split);

    for (const split of splits) {
      const prefix = foldAssistantTranscript(messageParts.slice(0, split));
      const boundary: FoldBoundary = JSON.parse(JSON.stringify(prefix.boundary));
      const step = foldStep({ boundary, parts: messageParts.slice(split) });

      expect(combine(prefix, step)).toStrictEqual({
        segments: whole.segments,
        items: whole.items,
        boundary: whole.boundary,
      });
    }
  });
});
