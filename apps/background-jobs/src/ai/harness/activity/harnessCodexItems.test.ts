import { describe, expect, it } from "@effect/vitest";
import { mainAgentMessagePart } from "@reintersect/database/agentTranscript";
import { Schema } from "effect";
import { CodexThreadItem } from "./harnessCodexItemSchema";
import { codexItemParts } from "./harnessCodexItems";

const item = (fields: Record<string, unknown>) =>
  Schema.decodeUnknownSync(CodexThreadItem)({ id: "item-1", ...fields });

const settled = (fields: Record<string, unknown>) => codexItemParts(item(fields), true);

const collab = (tool: string, fields: Record<string, unknown> = {}) =>
  settled({
    type: "collabAgentToolCall",
    tool,
    status: "completed",
    senderThreadId: "parent",
    receiverThreadIds: ["child-1"],
    prompt: null,
    model: null,
    reasoningEffort: null,
    agentsStates: { "child-1": { status: "completed", message: "pong" } },
    ...fields,
  });

describe("codexItemParts", () => {
  it("writes the main agent's prompt and the subagent's own words", () => {
    expect(
      settled({
        type: "userMessage",
        clientId: null,
        content: [
          { type: "text", text: "Reply with pong.", text_elements: [] },
          { type: "localImage", path: "/tmp/shot.png" },
        ],
      }),
    ).toStrictEqual([mainAgentMessagePart("Reply with pong.")]);
    expect(settled({ type: "agentMessage", text: "pong", phase: "final_answer" })).toStrictEqual([
      { type: "text", text: "pong", state: "done" },
    ]);
    expect(settled({ type: "agentMessage", text: "" })).toStrictEqual([]);
  });

  it("keeps the reasoning summary and falls back to its raw content", () => {
    expect(
      settled({ type: "reasoning", summary: ["**Planning**", "Then act."], content: ["raw"] }),
    ).toStrictEqual([{ type: "reasoning", text: "**Planning**\n\nThen act.", state: "done" }]);
    expect(settled({ type: "reasoning", summary: [], content: ["raw"] })).toStrictEqual([
      { type: "reasoning", text: "raw", state: "done" },
    ]);
  });

  it("shapes a command like the main agent's Codex bash step", () => {
    const command = {
      type: "commandExecution",
      command: "/bin/zsh -lc 'cat README.md'",
      cwd: "/reintersect/sandbox",
      status: "completed",
      commandActions: [
        { type: "read", command: "cat README.md", name: "README.md", path: "README.md" },
        { type: "search", command: "rg x", query: null, path: null },
        { type: "format", command: "prettier" },
      ],
      aggregatedOutput: "# Readme\n",
      exitCode: 0,
    };

    expect(codexItemParts(item({ ...command, status: "inProgress" }), false)).toStrictEqual([
      {
        type: "tool-bash",
        toolCallId: "item-1",
        providerExecuted: true,
        state: "input-available",
        input: {
          command: "/bin/zsh -lc 'cat README.md'",
          commandActions: [
            { type: "read", command: "cat README.md", name: "README.md", path: "README.md" },
            { type: "search", command: "rg x" },
            { type: "unknown", command: "prettier" },
          ],
        },
      },
    ]);
    expect(settled({ ...command, status: "declined", commandActions: [] })).toStrictEqual([
      {
        type: "tool-bash",
        toolCallId: "item-1",
        providerExecuted: true,
        state: "output-available",
        input: { command: "/bin/zsh -lc 'cat README.md'" },
        output: { exitCode: 0, output: "# Readme\n", status: "failed" },
      },
    ]);
  });

  it("writes one file change per changed file once the patch settles", () => {
    const patch = {
      type: "fileChange",
      changes: [
        { path: "a.ts", kind: { type: "add" }, diff: "+a" },
        { path: "b.ts", kind: { type: "update", move_path: null }, diff: "-b\n+b" },
      ],
    };

    expect(settled({ ...patch, status: "inProgress" })).toStrictEqual([]);
    expect(settled({ ...patch, status: "completed" })).toStrictEqual(
      [
        ["item-1-0", "create", "a.ts"],
        ["item-1-1", "modify", "b.ts"],
      ].map(([toolCallId, event, path]) => ({
        type: "dynamic-tool",
        toolName: "fileChange",
        toolCallId,
        providerExecuted: true,
        state: "output-available",
        input: { event, path },
        output: { event, path },
      })),
    );
  });

  it("names MCP calls like the main agent and keeps their structured result or error", () => {
    const call = {
      type: "mcpToolCall",
      server: "linear",
      tool: "list_issues",
      arguments: { team: "web" },
    };

    expect(
      settled({
        ...call,
        status: "completed",
        result: { content: [{ type: "text", text: "[]" }], structuredContent: { issues: [] } },
      }),
    ).toStrictEqual([
      {
        type: "dynamic-tool",
        toolName: "mcp__linear__list_issues",
        toolCallId: "item-1",
        providerExecuted: true,
        state: "output-available",
        input: { team: "web" },
        output: { issues: [] },
      },
    ]);
    expect(
      settled({ ...call, status: "failed", error: { message: "Unauthorized" } }),
    ).toMatchObject([{ state: "output-available", output: { error: "Unauthorized" } }]);
  });

  it("turns a host tool's text result back into data and keeps its failure", () => {
    const call = { type: "dynamicToolCall", tool: "ReadConversation", arguments: { id: "c1" } };

    expect(
      settled({
        ...call,
        status: "completed",
        success: true,
        contentItems: [{ type: "inputText", text: '{"title":"Plan"}' }],
      }),
    ).toStrictEqual([
      {
        type: "tool-ReadConversation",
        toolCallId: "item-1",
        providerExecuted: false,
        state: "output-available",
        input: { id: "c1" },
        output: { title: "Plan" },
      },
    ]);
    expect(
      settled({
        ...call,
        status: "failed",
        success: false,
        contentItems: [{ type: "inputText", text: "Not available here." }],
      }),
    ).toMatchObject([{ state: "output-error", errorText: "Not available here." }]);
  });

  it("settles a web search only once Codex completes it", () => {
    const search = { type: "webSearch", query: "effect schema", action: null, results: null };

    expect(codexItemParts(item(search), false)).toMatchObject([
      { type: "tool-webSearch", state: "input-available", input: { query: "effect schema" } },
    ]);
    expect(settled(search)).toMatchObject([{ state: "output-available", output: null }]);
  });

  it("shapes nested agent tools like the main agent's", () => {
    expect(
      collab("spawnAgent", {
        prompt: "Count the files.\nThen report.",
        model: "",
        reasoningEffort: "low",
        agentsStates: {},
      }),
    ).toStrictEqual([
      {
        type: "tool-Agent",
        toolCallId: "item-1",
        providerExecuted: true,
        state: "output-available",
        input: {
          description: "Count the files.",
          prompt: "Count the files.\nThen report.",
          reasoningEffort: "low",
        },
        output: { status: "async_launched", isAsync: true, agentId: "child-1" },
      },
    ]);
    expect(collab("sendInput", { prompt: "Again." })).toMatchObject([
      {
        type: "tool-send_input",
        input: { target: "child-1", message: "Again." },
        output: { agents: [{ agentId: "child-1", status: "completed", message: "pong" }] },
      },
    ]);
    expect(collab("wait")).toMatchObject([
      {
        type: "tool-wait_agent",
        input: { targets: ["child-1"] },
        output: { timedOut: false, agents: [{ agentId: "child-1", status: "completed" }] },
      },
    ]);
    expect(collab("closeAgent", { status: "inProgress" })).toMatchObject([
      { type: "tool-close_agent", state: "input-available", input: { target: "child-1" } },
    ]);
    expect(collab("listAgents")).toStrictEqual([]);
  });
});
