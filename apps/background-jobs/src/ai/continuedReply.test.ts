import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "vitest";
import { settleContinuedTail } from "#ai/continuedReply";

type Part = AgentUIMessage["parts"][number];

const message = (parts: Part[], role: AgentUIMessage["role"] = "assistant"): AgentUIMessage => ({
  id: "reply",
  role,
  parts,
});

const settleReply = (parts: Part[]) => settleContinuedTail([message(parts)])[0] as AgentUIMessage;

const reasoning = (value: string): Part => ({ type: "reasoning", text: value, state: "done" });
const text = (value: string): Part => ({ type: "text", text: value, state: "done" });
const stepStart: Part = { type: "step-start" };
const failedError: Part = {
  type: "data-agentError",
  id: "agent-error",
  data: {
    kind: "provider-billing",
    phase: "failed",
    provider: "OpenAICodex",
    title: "OpenAI needs billing attention",
    retryable: false,
  },
};
const dangling = {
  type: "tool-ReadFile",
  toolCallId: "call-1",
  state: "input-available",
  input: { path: "README.md" },
} as unknown as Part;
const providerExecuted = {
  type: "tool-web_search",
  toolCallId: "call-2",
  state: "input-available",
  providerExecuted: true,
  input: { query: "effect schedule" },
} as unknown as Part;
const answered = {
  type: "tool-ReadFile",
  toolCallId: "call-0",
  state: "output-available",
  input: { path: "package.json" },
  output: { content: "{}" },
} as unknown as Part;

describe("settleContinuedTail on the trailing reply", () => {
  it("turns tool calls that never got a result into interrupted errors", () => {
    const settled = settleReply([stepStart, answered, stepStart, dangling]);

    expect(settled.parts[1]).toBe(answered);
    expect(settled.parts[3]).toMatchObject({
      type: "tool-ReadFile",
      toolCallId: "call-1",
      state: "output-error",
      errorText: expect.stringContaining("interrupted"),
    });
  });

  it("settles provider-executed tool calls that never reported back the same way", () => {
    const settled = settleReply([stepStart, providerExecuted]);

    expect(settled.parts[1]).toMatchObject({
      toolCallId: "call-2",
      providerExecuted: true,
      state: "output-error",
    });
  });

  it("drops reasoning that no text or tool call ever followed", () => {
    const settled = settleReply([
      stepStart,
      reasoning("plan"),
      text("done"),
      stepStart,
      reasoning("half"),
      failedError,
    ]);

    expect(settled.parts).toStrictEqual([
      stepStart,
      reasoning("plan"),
      text("done"),
      stepStart,
      failedError,
    ]);
  });

  it("drops every reasoning part when the reply never produced content", () => {
    const settled = settleReply([stepStart, reasoning("half"), failedError]);

    expect(settled.parts).toStrictEqual([stepStart, failedError]);
  });

  it("keeps the failed error part so the continuation can overwrite it in place", () => {
    const settled = settleReply([stepStart, text("partial"), failedError]);

    expect(settled.parts).toContain(failedError);
  });
});

describe("settleContinuedTail on an empty settled reply", () => {
  it("drops a reply that settles to nothing and keeps the user turn before it", () => {
    const user = message([text("hi")], "user");
    const reasoningOnly = message([reasoning("half")]);

    expect(settleContinuedTail([user, reasoningOnly])).toStrictEqual([user]);
  });

  it("keeps a reply that still carries a part after settling", () => {
    const user = message([text("hi")], "user");
    const partial = message([stepStart, text("partial")]);

    expect(settleContinuedTail([user, partial])).toStrictEqual([user, partial]);
  });
});

describe("settleContinuedTail on the tail position", () => {
  it("only settles a trailing assistant message", () => {
    const user = message([text("hi")], "user");
    const assistant = message([stepStart, dangling]);

    expect(settleContinuedTail([assistant, user])).toStrictEqual([assistant, user]);
    expect(settleContinuedTail([user, assistant])[1]?.parts[1]).toMatchObject({
      state: "output-error",
    });
  });
});
