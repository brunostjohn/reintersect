import type { TranscriptPart } from "./types.ts";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  closerKind,
  getReasoningHeading,
  isChainPart,
  isErrorPart,
  isProgressUpdatePart,
  isTaskOutcomePart,
  startsWithReasoningHeading,
} from "./parts.ts";

const part = (value: unknown) => value as TranscriptPart;

describe("closing parts", () => {
  it("treats only text with words as a visible reply", () => {
    expect(closerKind(part({ type: "text", state: "done", text: "Done." }))).toStrictEqual(
      Option.some("text"),
    );
    expect(closerKind(part({ type: "text", state: "streaming", text: " \n " }))).toStrictEqual(
      Option.none(),
    );
  });

  it("recognises an agent error by its data part type", () => {
    const error = part({ type: "data-agentError", id: "agent-error", data: { kind: "internal" } });

    expect(isErrorPart(error)).toBe(true);
    expect(isErrorPart(part({ type: "data-userContent", data: {} }))).toBe(false);
  });

  it("closes on a progress update only once it has words", () => {
    const update = (input: unknown) =>
      part({ type: "tool-ReportProgress", state: "input-available", toolCallId: "up", input });

    expect(isProgressUpdatePart(update({ update: "Linear has no Platform team." }))).toBe(true);
    expect(isProgressUpdatePart(update({ update: "   " }))).toBe(false);
    expect(isProgressUpdatePart(update({}))).toBe(false);
    expect(isProgressUpdatePart(update(undefined))).toBe(false);
  });

  it("closes on a task outcome only once its sentence has words", () => {
    const outcome = (type: string, input: unknown) =>
      part({ type, state: "input-available", toolCallId: "outcome", input });

    expect(isTaskOutcomePart(outcome("tool-TaskComplete", { summary: "Filed it." }))).toBe(true);
    expect(isTaskOutcomePart(outcome("tool-TaskFailed", { reason: "No access." }))).toBe(true);
    expect(isTaskOutcomePart(outcome("tool-TaskComplete", { reason: "No access." }))).toBe(false);
    expect(isTaskOutcomePart(outcome("tool-TaskFailed", { reason: "" }))).toBe(false);
  });

  it("never closes on a task outcome whose arguments are still streaming", () => {
    const outcome = (state: string) =>
      part({
        type: "tool-TaskComplete",
        state,
        toolCallId: "outcome",
        input: { summary: "Fixed the bu" },
      });

    expect(isTaskOutcomePart(outcome("input-streaming"))).toBe(false);
    expect(closerKind(outcome("input-streaming"))).toStrictEqual(Option.none());
    expect(isTaskOutcomePart(outcome("input-available"))).toBe(true);
    expect(isTaskOutcomePart(outcome("output-available"))).toBe(true);
    expect(
      isTaskOutcomePart(part({ type: "tool-TaskComplete", input: { summary: "Done." } })),
    ).toBe(false);
  });
});

describe("isChainPart", () => {
  const tool = (name: string) =>
    part({ type: `tool-${name}`, state: "input-available", toolCallId: name, input: {} });

  it("shows coding work but hides infrastructure calls", () => {
    expect(isChainPart(tool("ReadFile"))).toBe(true);
    expect(isChainPart(tool("CaptureScreenshot"))).toBe(true);
    expect(isChainPart(tool("ListRepositories"))).toBe(false);
    expect(isChainPart(tool("CheckCommand"))).toBe(false);
  });

  it("shows the connector, todo, asset and emoji tools", () => {
    expect(isChainPart(tool("SearchConnectorTools"))).toBe(true);
    expect(isChainPart(tool("TodoWrite"))).toBe(true);
    expect(isChainPart(tool("ViewAsset"))).toBe(true);
    expect(isChainPart(tool("ListEmojis"))).toBe(true);
  });

  it("hides memory tools, step markers, sources and unknown parts", () => {
    expect(isChainPart(tool("SearchMemories"))).toBe(false);
    expect(isChainPart(part({ type: "step-start" }))).toBe(false);
    expect(isChainPart(part({ type: "source-url", sourceId: "s", url: "https://a.b" }))).toBe(
      false,
    );
    expect(isChainPart(part({ type: "text", text: "Visible text is a closer." }))).toBe(false);
  });

  it("shows a thought while it streams, even before it has words", () => {
    expect(isChainPart(part({ type: "reasoning", state: "streaming", text: "" }))).toBe(true);
    expect(isChainPart(part({ type: "reasoning", state: "done", text: "\n" }))).toBe(false);
    expect(isChainPart(part({ type: "reasoning", state: "done", text: "Plain." }))).toBe(true);
  });
});

describe("isChainPart for harness parts", () => {
  const OWN_OUTPUT = "/tmp/claude-1000/-reintersect-sandbox/e294744c/tasks/b92sw9t6q.output";

  const harness = (type: string, fields: Record<string, unknown> = {}) =>
    part({
      type,
      toolCallId: type,
      state: "output-available",
      input: {},
      output: {},
      providerExecuted: true,
      ...fields,
    });

  const dynamic = (toolName: string, fields: Record<string, unknown> = {}) =>
    harness("dynamic-tool", { toolName, ...fields });

  it.each([
    ["a native read", harness("tool-read", { input: { file_path: "src/a.ts" } }), true],
    ["a native write", harness("tool-write"), true],
    ["a native edit", harness("tool-edit"), true],
    ["a shell command", harness("tool-bash"), true],
    ["a glob", harness("tool-glob"), true],
    ["a grep", harness("tool-grep"), true],
    ["a web search", harness("tool-webSearch"), true],
    ["a subagent", harness("tool-Agent"), true],
    ["a legacy subagent", harness("tool-Task"), true],
    ["a page fetch", harness("tool-WebFetch"), true],
    ["a skill", harness("tool-Skill"), true],
    ["a notebook edit", harness("tool-NotebookEdit"), true],
    ["a plan exit", harness("tool-ExitPlanMode"), true],
    ["a monitor", harness("tool-Monitor"), true],
    ["a language server call", harness("tool-LSP"), true],
    ["a Codex patch", harness("tool-apply_patch", { input: "*** Begin Patch" }), true],
    ["a Codex image view", harness("tool-view_image"), true],
    [
      "a known name the harness did not execute",
      harness("tool-read", { providerExecuted: false }),
      true,
    ],
    ["an unknown provider-executed tool", harness("tool-NewHarnessTool"), true],
    [
      "an unknown tool the provider did not run",
      harness("tool-NewHostTool", { providerExecuted: false }),
      false,
    ],
    ["an MCP call", dynamic("mcp__linear__list_issues"), true],
    ["a Codex file change", dynamic("fileChange", { input: { event: "create", path: "a" } }), true],
    ["a tool search", harness("tool-ToolSearch"), false],
    ["a task output poll", harness("tool-TaskOutput"), false],
    ["a task stop", harness("tool-TaskStop"), false],
    ["a plan mode entry", harness("tool-EnterPlanMode"), false],
    ["an MCP resource listing", harness("tool-ListMcpResourcesTool"), false],
    ["a quiet dynamic tool", dynamic("ToolSearch"), false],
    [
      "a read of its own task output",
      harness("tool-read", { input: { file_path: OWN_OUTPUT } }),
      false,
    ],
  ])("classifies %s", (_name, candidate, shown) => {
    expect(isChainPart(candidate)).toBe(shown);
  });

  it("ignores the call's state for a step whose classification needs no input", () => {
    const states = ["input-streaming", "input-available", "output-available", "output-error"];

    for (const state of states) {
      expect(isChainPart(harness("tool-bash", { state, input: undefined }))).toBe(true);
      expect(isChainPart(harness("tool-apply_patch", { state, input: "*** Begin" }))).toBe(true);
      expect(isChainPart(dynamic("mcp__linear__list_issues", { state }))).toBe(true);
      expect(isChainPart(harness("tool-ToolSearch", { state }))).toBe(false);
    }
  });

  it("hides a step that depends on its input until the input has streamed", () => {
    const streaming = { state: "input-streaming", input: undefined };

    expect(isChainPart(harness("tool-read", streaming))).toBe(false);
    expect(isChainPart(dynamic("fileChange", streaming))).toBe(false);
    expect(isChainPart(harness("tool-read", { state: "input-available" }))).toBe(true);
    expect(isChainPart(dynamic("fileChange", { state: "input-available" }))).toBe(true);
  });

  it.each(["TaskList", "TaskCreate", "TaskGet", "TaskUpdate"])(
    "shows %s only once its settled output carries a task list",
    (name) => {
      const tasks = {
        tasks: [
          { subject: "Read the parser", status: "completed", activeForm: "Reading the parser" },
          { subject: "Add jitter", status: "in_progress" },
          { subject: "Old idea", status: "deleted" },
        ],
      };

      expect(isChainPart(harness(`tool-${name}`, { output: tasks }))).toBe(true);
      expect(isChainPart(harness(`tool-${name}`, { output: { tasks: [] } }))).toBe(true);
      expect(isChainPart(harness(`tool-${name}`, { output: { task: { id: "1" } } }))).toBe(false);
      expect(isChainPart(harness(`tool-${name}`, { output: { tasks: [{ subject: "x" }] } }))).toBe(
        false,
      );
      expect(
        isChainPart(harness(`tool-${name}`, { state: "input-available", output: undefined })),
      ).toBe(false);
      expect(
        isChainPart(harness(`tool-${name}`, { state: "output-error", errorText: "No task." })),
      ).toBe(false);
    },
  );

  it("shows a Codex plan once its input has a plan, or once it settles without one", () => {
    const plan = { plan: [{ step: "Read the parser", status: "in_progress" }] };
    const updatePlan = (fields: Record<string, unknown>) =>
      harness("tool-update_plan", { output: undefined, ...fields });

    expect(isChainPart(updatePlan({ state: "input-streaming", input: plan }))).toBe(true);
    expect(isChainPart(updatePlan({ state: "input-available", input: plan }))).toBe(true);
    expect(isChainPart(updatePlan({ state: "output-available", input: plan }))).toBe(true);
    expect(isChainPart(updatePlan({ state: "input-streaming", input: undefined }))).toBe(false);
    expect(isChainPart(updatePlan({ state: "input-streaming", input: { plan: [{}] } }))).toBe(
      false,
    );
    expect(isChainPart(updatePlan({ state: "input-available", input: {} }))).toBe(false);
    expect(isChainPart(updatePlan({ state: "output-available", input: {} }))).toBe(true);
    expect(isChainPart(updatePlan({ state: "output-error", input: {} }))).toBe(true);
  });

  it("shows the app builder's preview and publish steps", () => {
    expect(isChainPart(harness("tool-ShowAppPreview", { providerExecuted: false }))).toBe(true);
    expect(isChainPart(harness("tool-ProposeAppPublish", { providerExecuted: false }))).toBe(true);
  });

  it("keeps the existing classification of host and client tools", () => {
    expect(isChainPart(harness("tool-multiChoice", { providerExecuted: false }))).toBe(true);
    expect(isChainPart(harness("tool-TodoWrite"))).toBe(true);
    expect(isChainPart(harness("tool-SearchMemories", { providerExecuted: false }))).toBe(false);
    expect(isChainPart(harness("tool-CheckCommand"))).toBe(false);
  });
});

describe("getReasoningHeading", () => {
  it("reads a bold first line as the heading", () => {
    expect(getReasoningHeading("**Planning**\nFirst body.")).toBe("Planning");
    expect(getReasoningHeading("\n  **Planning**  ")).toBe("Planning");
  });

  it("reads an unterminated heading while it streams", () => {
    expect(getReasoningHeading("**Plann")).toBe("Plann");
  });

  it("ignores prose and bold text that is not the whole line", () => {
    expect(getReasoningHeading("First thought.")).toBeUndefined();
    expect(getReasoningHeading("**Planning** the next step")).toBeUndefined();
    expect(startsWithReasoningHeading("First thought.")).toBe(false);
    expect(startsWithReasoningHeading("**Regrouping**\nSecond body.")).toBe(true);
  });
});
