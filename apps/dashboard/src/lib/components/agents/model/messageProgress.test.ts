import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { describe, expect, it } from "vitest";
import { isMoreAdvanced } from "$lib/components/agents/model/messageProgress";

const assistant = (...states: string[]) =>
  ({
    id: "message-1",
    role: "assistant",
    parts: states.map((state, index) => ({
      type: "tool-createConnection",
      toolCallId: `call-${index}`,
      state,
    })),
  }) as unknown as AgentUIMessage;

describe("isMoreAdvanced", () => {
  it("prefers the copy that carries more parts", () => {
    expect(
      isMoreAdvanced(assistant("input-available", "input-available"), assistant("input-available")),
    ).toBe(true);
    expect(
      isMoreAdvanced(assistant("input-available"), assistant("input-available", "input-available")),
    ).toBe(false);
  });

  it("breaks a length tie on resolved tool calls", () => {
    expect(isMoreAdvanced(assistant("output-available"), assistant("input-available"))).toBe(true);
    expect(isMoreAdvanced(assistant("input-available"), assistant("output-available"))).toBe(false);
  });

  it("prefers neither copy when both have advanced equally", () => {
    expect(isMoreAdvanced(assistant("output-available"), assistant("output-available"))).toBe(
      false,
    );
  });
});
