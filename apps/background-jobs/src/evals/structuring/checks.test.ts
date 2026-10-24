import type { StatusExpectation } from "@reintersect/chat-structuring/script";
import { describe, expect, it } from "@effect/vitest";
import { CORPUS, corpusById } from "@reintersect/chat-structuring/corpus";
import { Option } from "effect";
import { stateMachineCheck } from "#evals/structuring/checks";

const ACTIVE_DRIFT = Option.getOrThrow(corpusById("active-drift"));

const expecting = (expectation: Pick<StatusExpectation, "atMs" | "conversation" | "phase">) => ({
  ...ACTIVE_DRIFT,
  expectations: {
    ...ACTIVE_DRIFT.expectations,
    status: [{ ...expectation, waitingOn: [], why: "Checked by the test" }],
  },
});

describe("stateMachineCheck", () => {
  it.each(CORPUS)("$id reaches every decided, doing and done expectation", (script) => {
    expect(stateMachineCheck(script)).toEqual([]);
  });

  it("reaches done and doing said in chat through the status machine", () => {
    expect(
      stateMachineCheck(
        expecting({ atMs: 965_000, conversation: "thumbnail-fix", phase: "doing" }),
      ),
    ).toEqual(["active-drift thumbnail-fix at 965000ms: expected doing, machine says done"]);
  });

  it("reports a done expectation that neither events nor the chat can reach", () => {
    expect(
      stateMachineCheck(
        expecting({ atMs: 492_000, conversation: "assistant-vs-runs", phase: "done" }),
      ),
    ).toEqual(["active-drift assistant-vs-runs at 492000ms: expected done, machine says nothing"]);
  });
});
