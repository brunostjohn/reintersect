import type { AllParts } from "$lib/components/agents/parts/types";
import { describe, expect, it } from "vitest";
import { harnessTurnItems } from "./harnessCoverageFixtures";
import { normalizeHarnessItem } from "./harnessItems";

const LIVE = { live: true };

const normalize = (...parts: unknown[]) =>
  parts.flatMap((part) => normalizeHarnessItem(part as AllParts, LIVE));

const previewOf = (part: unknown) => {
  const [item] = harnessTurnItems([{ type: "step-start" }, part]).items;

  return normalizeHarnessItem(item?.part as AllParts, LIVE);
};

const tool = (type: string, fields: Record<string, unknown>) => ({
  type,
  toolCallId: `${type}-1`,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

describe("harness web search", () => {
  it("keeps Claude's query and the sources it found", () => {
    const [part] = normalize(
      tool("tool-webSearch", {
        input: { query: "svelte 5 runes" },
        output: {
          query: "svelte 5 runes",
          results: [
            {
              tool_use_id: "srvtoolu_1",
              content: [
                { title: "Runes", url: "https://svelte.dev/docs/svelte/what-are-runes" },
                { title: "Runes again", url: "https://svelte.dev/docs/svelte/what-are-runes" },
                { title: "Blog", url: "https://svelte.dev/blog/runes" },
              ],
            },
            "Svelte 5 introduced runes.",
          ],
          durationSeconds: 1.2,
        },
      }),
    );

    expect(part).toStrictEqual({
      type: "harness-step",
      toolCallId: "tool-webSearch-1",
      toolName: "webSearch",
      state: "output-available",
      step: {
        kind: "webSearch",
        query: "svelte 5 runes",
        sources: [
          {
            hostname: "svelte.dev",
            url: "https://svelte.dev/docs/svelte/what-are-runes",
            title: "Runes",
          },
          { hostname: "svelte.dev", url: "https://svelte.dev/blog/runes", title: "Blog" },
        ],
      },
    });
  });

  it("keeps the query and the sources in the preview", () => {
    const [part] = previewOf(
      tool("tool-webSearch", {
        input: { query: "svelte 5 runes" },
        output: {
          query: "svelte 5 runes",
          results: [{ content: [{ title: "Blog", url: "https://svelte.dev/blog/runes" }] }],
        },
      }),
    );

    expect(part).toMatchObject({
      type: "harness-step",
      step: {
        kind: "webSearch",
        query: "svelte 5 runes",
        sources: [{ hostname: "svelte.dev", url: "https://svelte.dev/blog/runes", title: "Blog" }],
      },
    });
  });

  it("reads Codex's page action as a source and survives a search with no results", () => {
    const [opened, searching] = normalize(
      tool("tool-webSearch", {
        input: { query: "effect schema" },
        output: { type: "openPage", url: "https://effect.website/docs/schema" },
      }),
      tool("tool-webSearch", { state: "input-available", input: { query: "effect match" } }),
    );

    expect(opened).toMatchObject({
      step: {
        kind: "webSearch",
        query: "effect schema",
        sources: [{ hostname: "effect.website", url: "https://effect.website/docs/schema" }],
      },
    });
    expect(searching).toMatchObject({
      state: "input-available",
      step: { kind: "webSearch", query: "effect match", sources: [] },
    });
  });
});

describe("harness subagents", () => {
  it("keeps a finished subagent's brief and its answer", () => {
    const [part] = normalize(
      tool("tool-Agent", {
        input: { description: "Count files", prompt: "Count the files.", subagent_type: "Explore" },
        output: {
          status: "completed",
          agentId: "agent-1",
          content: [
            { type: "text", text: "There are 4 files." },
            { type: "text", text: "Two are hidden." },
          ],
        },
      }),
    );

    expect(part).toMatchObject({
      type: "harness-step",
      step: {
        kind: "subagent",
        description: "Count files",
        subagentType: "Explore",
        prompt: "Count the files.",
        result: "There are 4 files.\n\nTwo are hidden.",
        background: false,
        agentId: "agent-1",
      },
    });
  });

  it("reads the older Task tool as a subagent", () => {
    const [part] = normalize(
      tool("tool-Task", { input: { description: "Count files" }, output: "There are 4 files." }),
    );

    expect(part).toMatchObject({
      toolName: "Task",
      step: { kind: "subagent", description: "Count files", result: "There are 4 files." },
    });
  });

  it("keeps a subagent that failed with its error", () => {
    const [part] = normalize(
      tool("tool-Agent", {
        state: "output-error",
        input: { description: "Count files", prompt: "Count the files." },
        errorText: "Subagent crashed",
      }),
    );

    expect(part).toMatchObject({
      state: "output-error",
      errorText: "Subagent crashed",
      step: { kind: "subagent", description: "Count files", result: undefined, background: false },
    });
  });
});

describe("harness fallback steps", () => {
  it("names an MCP tool and its server", () => {
    const [part] = normalize({
      type: "dynamic-tool",
      toolName: "mcp__linear__get_issue",
      toolCallId: "mcp-1",
      state: "output-available",
      input: { id: "REI-1" },
      output: { title: "Ship it" },
    });

    expect(part).toStrictEqual({
      type: "harness-step",
      toolCallId: "mcp-1",
      toolName: "mcp__linear__get_issue",
      state: "output-available",
      step: {
        kind: "tool",
        name: "get_issue",
        server: "linear",
        input: { id: "REI-1" },
        output: { title: "Ship it" },
      },
    });
  });

  it("keeps an invalid call with the input the model sent and its error", () => {
    const [part] = normalize({
      type: "dynamic-tool",
      toolName: "Unknown",
      toolCallId: "invalid-1",
      state: "output-error",
      input: undefined,
      rawInput: { nope: true },
      errorText: "Model tried to call unavailable tool 'Unknown'.",
    });

    expect(part).toStrictEqual({
      type: "harness-step",
      toolCallId: "invalid-1",
      toolName: "Unknown",
      state: "output-error",
      errorText: "Model tried to call unavailable tool 'Unknown'.",
      step: { kind: "tool", name: "Unknown", input: { nope: true }, output: undefined },
    });
  });

  it("keeps every other harness tool as a generic step", () => {
    const parts = normalize(
      tool("tool-EnterWorktree", { input: { name: "retry-jitter" } }),
      tool("tool-LSP", { state: "input-available", input: { operation: "hover" } }),
    );

    expect(parts.map((part) => part.type)).toStrictEqual(["harness-step", "harness-step"]);
  });

  it("names an MCP tool from its preview and leaves its input and output to the detail", () => {
    const [part] = previewOf({
      type: "dynamic-tool",
      toolName: "mcp__linear__get_issue",
      toolCallId: "mcp-1",
      state: "output-available",
      providerExecuted: true,
      input: { id: "REI-1" },
      output: { title: "Ship it" },
    });

    expect(part).toStrictEqual({
      type: "harness-step",
      toolCallId: "mcp-1",
      toolName: "mcp__linear__get_issue",
      state: "output-available",
      hasDetail: true,
      step: {
        kind: "tool",
        name: "get_issue",
        server: "linear",
        input: undefined,
        output: undefined,
      },
    });
  });

  it("keeps a generic step for a tool the fold showed only as a preview", () => {
    const [part] = previewOf(
      tool("tool-EnterWorktree", { input: { name: "retry-jitter" }, output: "Switched." }),
    );

    expect(part).toMatchObject({
      type: "harness-step",
      toolName: "EnterWorktree",
      step: { kind: "tool", name: "EnterWorktree" },
    });
  });
});
