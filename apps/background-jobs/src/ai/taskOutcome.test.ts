import type { AgentUIMessage } from "#exports/ai/index";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { getTaskOutcome, recordedTaskOutcome } from "./taskOutcome";

const completePart = {
  type: "tool-TaskComplete",
  toolCallId: "call-1",
  state: "output-available",
  input: { summary: "Filed three Linear issues." },
  output: { acknowledged: true },
} as unknown as AgentUIMessage["parts"][number];

const reply = (parts: AgentUIMessage["parts"]): AgentUIMessage => ({
  id: "assistant-1",
  role: "assistant",
  parts,
});

const declared = getTaskOutcome(reply([completePart]));

describe("recordedTaskOutcome", () => {
  it("reports the declared kind when no nudge was needed", () => {
    expect(recordedTaskOutcome(declared, Option.none())).toStrictEqual({
      outcome: "complete",
      declared_after_nudge: false,
    });
  });

  it("marks a declaration that only arrived after the nudge", () => {
    expect(recordedTaskOutcome(declared, Option.some("declared"))).toStrictEqual({
      outcome: "complete",
      declared_after_nudge: true,
    });
  });

  it("reports the residual when the nudge ran and still produced nothing", () => {
    expect(recordedTaskOutcome(Option.none(), Option.some("undeclared"))).toStrictEqual({
      outcome: "undeclared_after_nudge",
      declared_after_nudge: false,
    });
  });

  it("reports a plain missing declaration when no nudge ran", () => {
    expect(recordedTaskOutcome(Option.none(), Option.none())).toStrictEqual({
      outcome: "no_declaration",
      declared_after_nudge: false,
    });
  });
});
