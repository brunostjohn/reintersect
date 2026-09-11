import type { AgentUIMessage } from "#exports/ai/index";
import { agentErrorPart } from "@reintersect/database/agentFixtures";
import { describe, expect, it } from "vitest";
import { turnResultOf } from "./turnResult";

const message = (parts: AgentUIMessage["parts"]): AgentUIMessage => ({
  id: "assistant-1",
  role: "assistant",
  parts,
});

describe("turnResultOf", () => {
  it("reports a declined turn when the model refused", () => {
    expect(
      turnResultOf(
        message([
          { type: "text", text: "partial" },
          agentErrorPart({ kind: "provider-declined", phase: "failed" }),
        ]),
      ),
    ).toBe("declined");
  });

  it("reports an answered turn for any other error kind", () => {
    expect(
      turnResultOf(message([agentErrorPart({ kind: "provider-overloaded", phase: "failed" })])),
    ).toBe("answered");
  });

  it("reports an answered turn for a plain text reply", () => {
    expect(turnResultOf(message([{ type: "text", text: "done" }]))).toBe("answered");
  });
});
