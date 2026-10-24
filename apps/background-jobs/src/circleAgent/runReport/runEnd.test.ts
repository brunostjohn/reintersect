import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { runEndOutcome } from "./runEnd";

const summary = (overrides: Readonly<Record<string, unknown>> = {}) =>
  ({
    pendingClientTools: [],
    outcome: null,
    lastText: "Opened the pull request.",
    ...overrides,
  }) as never;

describe("runEndOutcome", () => {
  it("reads a declared completion with its sentence and final message", () => {
    const end = runEndOutcome({
      failed: false,
      summary: Option.some(
        summary({ outcome: { anchor: 3, kind: "complete", sentence: "Fixed the retries." } }),
      ),
      pendingApprovals: [],
    });

    expect(end.outcome).toBe("complete");
    expect(end.sentence).toEqual(Option.some("Fixed the retries."));
    expect(end.finalMessage).toEqual(Option.some("Opened the pull request."));
    expect(end.waitingOn).toEqual([]);
  });

  it("reports a run that crashed as failed even when it declared nothing", () => {
    const end = runEndOutcome({ failed: true, summary: Option.none(), pendingApprovals: [] });

    expect(end.outcome).toBe("failed");
  });

  it("reports a run that stopped on a question as waiting, with what it asked", () => {
    const end = runEndOutcome({
      failed: false,
      summary: Option.some(
        summary({
          pendingClientTools: [
            {
              toolCallId: "call-1",
              type: "tool-multiChoice",
              input: { questions: [{ title: "Which environment should I deploy to?" }] },
            },
          ],
        }),
      ),
      pendingApprovals: ["stripe_create_refund"],
    });

    expect(end.outcome).toBe("waiting");
    expect(end.waitingOn).toEqual([
      "Which environment should I deploy to?",
      "stripe_create_refund",
    ]);
  });

  it("calls a run that ended without declaring undeclared", () => {
    const end = runEndOutcome({
      failed: false,
      summary: Option.some(summary()),
      pendingApprovals: [],
    });

    expect(end.outcome).toBe("undeclared");
  });
});
