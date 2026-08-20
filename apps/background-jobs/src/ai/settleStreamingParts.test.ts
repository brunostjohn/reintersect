import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { settleStreamingParts } from "./settleStreamingParts";

type AgentUIMessagePart = AgentUIMessage["parts"][number];

const part = (fields: Record<string, unknown>) => fields as unknown as AgentUIMessagePart;

const reasoning = (state: string) => part({ type: "reasoning", text: "pondering", state });

const text = (state: string) => part({ type: "text", text: "an answer", state });

const workbenchCall = (state: string) =>
  part({
    type: "tool-COMPOSIO_REMOTE_WORKBENCH",
    toolCallId: "workbench-1",
    state,
    input: { code_to_execute: "print(1)" },
  });

const assistant = (parts: AgentUIMessagePart[], id = "message-1") =>
  ({ id, role: "assistant", parts }) as AgentUIMessage;

describe("settleStreamingParts", () => {
  it("marks a reasoning part the stream never closed as done", () => {
    const settled = settleStreamingParts(assistant([reasoning("streaming")]));

    expect(settled.parts[0]).toMatchObject({ type: "reasoning", state: "done" });
  });

  it("marks a streaming text part as done", () => {
    const settled = settleStreamingParts(assistant([text("streaming")]));

    expect(settled.parts[0]).toMatchObject({ type: "text", state: "done" });
  });

  it("returns the identical message when every part is already settled", () => {
    const original = assistant([reasoning("done"), text("done")]);

    expect(settleStreamingParts(original)).toBe(original);
  });

  it("never promotes tool parts out of their unfinished states", () => {
    const original = assistant([
      workbenchCall("input-streaming"),
      workbenchCall("input-available"),
      workbenchCall("approval-requested"),
    ]);

    expect(settleStreamingParts(original)).toBe(original);
  });

  it("settles prose while leaving stateless and tool parts untouched", () => {
    const errorPart = part({
      type: "data-agentError",
      id: "agent-error",
      data: { kind: "internal" },
    });
    const pendingTool = workbenchCall("input-available");

    const settled = settleStreamingParts(
      assistant([reasoning("streaming"), errorPart, pendingTool]),
    );

    expect(settled.parts[0]).toMatchObject({ type: "reasoning", state: "done" });
    expect(settled.parts[1]).toBe(errorPart);
    expect(settled.parts[2]).toBe(pendingTool);
  });
});
