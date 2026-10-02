import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { CodingToolState } from "$lib/components/agents/parts/codingActivity";
import type { HarnessStep, HarnessStepPart } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { getRunningLine } from "$lib/components/teams/postView/agentRuns/runActivity";
import { getHarnessStepActivity, getStepErrorText, stepCodeBlock } from "./harnessStepActivity";

interface StepOptions {
  readonly state?: CodingToolState;
  readonly errorText?: string;
}

const stepPart = (step: HarnessStep, { state = "output-available", errorText }: StepOptions = {}) =>
  ({
    type: "harness-step",
    toolCallId: "toolu_1",
    toolName: "Agent",
    state,
    step,
    ...(errorText === undefined ? {} : { errorText }),
  }) satisfies HarnessStepPart;

const labelOf = (step: HarnessStep, options?: StepOptions) =>
  getHarnessStepActivity(stepPart(step, options)).label;

const iconOf = (step: HarnessStep, options?: StepOptions) =>
  getHarnessStepActivity(stepPart(step, options)).icon.type;

const TOOL: HarnessStep = { kind: "tool", name: "ToolSearch", input: {}, output: undefined };

const MCP_TOOL: HarnessStep = {
  kind: "tool",
  name: "get_issue",
  server: "linear",
  input: {},
  output: {},
};

const SUBAGENT: HarnessStep = {
  kind: "subagent",
  description: "List files in cwd",
  prompt: "List the files.",
  background: false,
};

const COMMAND: HarnessStep = {
  kind: "backgroundCommand",
  command: "pnpm dev",
  description: "Start the dev server",
};

describe("getHarnessStepActivity for tools", () => {
  it("names the tool as a mono subject", () => {
    expect(getHarnessStepActivity(stepPart(TOOL)).labelParts).toStrictEqual([
      { text: "Used ", kind: "text" },
      { text: "ToolSearch", kind: "subject" },
      { text: ".", kind: "text" },
    ]);
    expect(labelOf(TOOL, { state: "input-available" })).toBe("Using ToolSearch…");
  });

  it("says which server an MCP tool came from", () => {
    expect(labelOf(MCP_TOOL)).toBe("Used get_issue from linear.");
    expect(labelOf(MCP_TOOL, { state: "input-streaming" })).toBe("Using get_issue from linear…");
  });

  it("marks a failed or declined tool", () => {
    expect(labelOf(MCP_TOOL, { state: "output-error" })).toBe(
      "Couldn't use get_issue from linear.",
    );
    expect(iconOf(MCP_TOOL, { state: "output-error" })).toBe("alert");
    expect(labelOf(TOOL, { state: "output-denied" })).toBe("You declined this step.");
    expect(iconOf(TOOL, { state: "output-denied" })).toBe("ban");
  });
});

describe("getHarnessStepActivity for web searches", () => {
  const search: HarnessStep = { kind: "webSearch", query: "svelte 5 runes", sources: [] };

  it("reads like the web search the Reintersect agent runs", () => {
    expect(labelOf(search)).toBe("Searched the web for svelte 5 runes.");
    expect(labelOf(search, { state: "input-available" })).toBe(
      "Searching the web for svelte 5 runes…",
    );
    expect(labelOf(search, { state: "output-error" })).toBe("Couldn't search the web. Try again.");
  });

  it("still reads as a search before the query arrives", () => {
    const unqueried: HarnessStep = { kind: "webSearch", sources: [] };

    expect(labelOf(unqueried, { state: "input-streaming" })).toBe("Searching the web…");
    expect(labelOf(unqueried)).toBe("Searched the web.");
    expect(iconOf(unqueried)).toBe("search");
  });
});

describe("getHarnessStepActivity for subagents", () => {
  it("describes the job it was given, running and settled", () => {
    expect(labelOf(SUBAGENT, { state: "input-available" })).toBe(
      "Running a subagent to list files in cwd…",
    );
    expect(labelOf(SUBAGENT)).toBe("Ran a subagent to list files in cwd.");
    expect(iconOf(SUBAGENT)).toBe("bot");
  });

  it("says a background subagent only started", () => {
    expect(labelOf({ ...SUBAGENT, background: true })).toBe(
      "Started a background subagent to list files in cwd.",
    );
    expect(labelOf({ ...SUBAGENT, background: true, result: "4 files." })).toBe(
      "Ran a subagent to list files in cwd.",
    );
  });

  it("keeps an acronym at the start of a description", () => {
    expect(labelOf({ ...SUBAGENT, description: "QA the login flow" })).toBe(
      "Ran a subagent to QA the login flow.",
    );
  });

  it("fails loudly and survives a missing description", () => {
    expect(labelOf(SUBAGENT, { state: "output-error" })).toBe(
      "Subagent failed to list files in cwd.",
    );
    expect(iconOf(SUBAGENT, { state: "output-error" })).toBe("alert");
    expect(labelOf({ kind: "subagent", background: false }, { state: "input-available" })).toBe(
      "Running a subagent…",
    );
    expect(labelOf({ kind: "subagent", description: "  ", background: false })).toBe(
      "Ran a subagent.",
    );
    expect(labelOf({ kind: "subagent", background: true })).toBe("Started a background subagent.");
    expect(labelOf({ kind: "subagent", background: false }, { state: "output-error" })).toBe(
      "Subagent failed.",
    );
  });
});

describe("getHarnessStepActivity for background commands", () => {
  it("shows the command as the subject of the sentence", () => {
    expect(getHarnessStepActivity(stepPart(COMMAND)).labelParts).toStrictEqual([
      { text: "Started ", kind: "text" },
      { text: "pnpm dev", kind: "subject" },
      { text: " in the background.", kind: "text" },
    ]);
    expect(labelOf(COMMAND, { state: "input-available" })).toBe(
      "Starting pnpm dev in the background…",
    );
    expect(labelOf(COMMAND, { state: "output-error" })).toBe(
      "Couldn't start pnpm dev in the background.",
    );
    expect(iconOf(COMMAND)).toBe("terminal");
  });
});

describe("step details", () => {
  it("formats a tool's input and output for the code block", () => {
    expect(stepCodeBlock({ id: "REI-1" })).toStrictEqual(
      Option.some({ language: "json", content: '{\n  "id": "REI-1"\n}' }),
    );
    expect(stepCodeBlock("plain words")).toStrictEqual(
      Option.some({ language: "plaintext", content: "plain words" }),
    );
    expect(stepCodeBlock([1, 2])).toStrictEqual(
      Option.some({ language: "json", content: "[\n  1,\n  2\n]" }),
    );
  });

  it("has nothing to show for an absent or empty value", () => {
    expect(stepCodeBlock(undefined)).toStrictEqual(Option.none());
    expect(stepCodeBlock(null)).toStrictEqual(Option.none());
    expect(stepCodeBlock("   ")).toStrictEqual(Option.none());
    expect(stepCodeBlock({})).toStrictEqual(Option.none());
  });

  it("only reports an error for a failed step", () => {
    expect(getStepErrorText(stepPart(TOOL, { state: "output-error", errorText: " boom " }))).toBe(
      "boom",
    );
    expect(getStepErrorText(stepPart(TOOL, { errorText: "stale" }))).toBe("");
  });
});

describe("run card activity", () => {
  it("describes the last finished step instead of a generic working line", () => {
    const message = {
      id: "assistant-1",
      role: "assistant",
      parts: [
        { type: "step-start" },
        {
          type: "tool-Agent",
          toolCallId: "toolu_agent",
          state: "output-available",
          providerExecuted: true,
          input: { description: "Count files", prompt: "Count the files." },
          output: { status: "completed", content: [{ type: "text", text: "4 files." }] },
        },
      ],
    } as unknown as AgentUIMessage;

    expect(
      getRunningLine({
        message,
        summary: undefined,
        conversationType: "claudeCode",
        entries: [],
        metadataReady: true,
      }),
    ).toBe("Ran a subagent to count files.");
  });
});
