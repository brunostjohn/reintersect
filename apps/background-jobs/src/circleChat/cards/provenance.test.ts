import type { StatusPhase } from "@reintersect/chat-structuring/contract";
import type { StatusChange, StatusEvidence } from "@reintersect/chat-structuring/status";
import { describe, expect, it } from "@effect/vitest";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { Option } from "effect";
import { refreshCause, statusCauseOf } from "#circleChat/cards/provenance";
import {
  STRUCTURING_SETTLED_PROMPT_VERSION,
  STRUCTURING_STATUS_PROMPT_VERSION,
} from "#circleChat/prompts/cards";

interface ChangeOptions {
  readonly cause: StatusEvidence;
  readonly from?: StatusPhase;
  readonly to?: StatusPhase;
}

const changeOf = ({ cause, from = "discussing", to = "waiting" }: ChangeOptions): StatusChange => ({
  from,
  to,
  waitingOn: [],
  setBy: "machine",
  cause,
});

const INFERENCE: StatusEvidence = {
  _tag: "Inference",
  atMs: 2000,
  evidenceAtMs: 1000,
  source: "chat",
  phase: "waiting",
  waitingOn: [],
  waitingOnRoom: true,
  evidenceMessageIds: ["m1"],
  confidence: 0.9,
};

const causeOf = (options: ChangeOptions) =>
  statusCauseOf({ change: changeOf(options), inferenceCause: "model" });

describe("statusCauseOf", () => {
  it("names the event behind a hard change", () => {
    const work = (source: "agentRun" | "pullRequest" | "linear", state: "started" | "succeeded") =>
      causeOf({ cause: { _tag: "Work", atMs: 1, workId: "w1", source, state } });

    expect(work("agentRun", "started")).toBe("run_started");
    expect(work("agentRun", "succeeded")).toBe("run_finished");
    expect(work("pullRequest", "started")).toBe("pull_request");
    expect(work("linear", "succeeded")).toBe("linear");
    expect(causeOf({ cause: { _tag: "DecisionPublished", atMs: 1, decisionId: "d1" } })).toBe(
      "decision_published",
    );
    expect(causeOf({ cause: { _tag: "Sweep", atMs: 1, engaged: true } })).toBe("quiet_sweep");
    expect(
      causeOf({
        cause: { _tag: "Sweep", atMs: 1, engaged: true },
        from: "doing",
        to: "discussing",
      }),
    ).toBe("doing_expired");
  });

  it("tells a reopening message from one the rules waited on", () => {
    const message: StatusEvidence = {
      _tag: "Message",
      atMs: 1,
      authorId: "ada",
      acts: ["question"],
      addressedTo: ["kai"],
    };

    expect(causeOf({ cause: message, from: "quiet", to: "discussing" })).toBe("reopened");
    expect(causeOf({ cause: message, from: "done", to: "waiting" })).toBe("reopened");
    expect(causeOf({ cause: message })).toBe("rules");
    expect(causeOf({ cause: { _tag: "Reaction", atMs: 1, actorId: "kai" } })).toBe("rules");
  });

  it("uses the caller's cause for an inference and person for an override", () => {
    expect(
      statusCauseOf({ change: changeOf({ cause: INFERENCE }), inferenceCause: "call_agreed" }),
    ).toBe("call_agreed");
    expect(
      causeOf({
        cause: { _tag: "Override", atMs: 1, actorId: "ada", phase: "waiting", waitingOn: [] },
      }),
    ).toBe("person");
  });
});

describe("refreshCause", () => {
  it("points a model change at its card task, prompt, rules and confidence", () => {
    expect(
      refreshCause({
        change: changeOf({ cause: INFERENCE }),
        inferred: Option.some({ inferredBy: "status", confidence: 0.9 }),
        requestKey: "card-refresh-1",
      }),
    ).toEqual({
      cause: "model",
      provenance: Option.some({
        cardTaskRequestKey: "card-refresh-1",
        cardTask: "status",
        confidence: 0.9,
        promptVersion: STRUCTURING_STATUS_PROMPT_VERSION,
        rulesVersion: RULES_VERSION,
      }),
    });
    expect(
      refreshCause({
        change: changeOf({ cause: INFERENCE, to: "agreed" }),
        inferred: Option.some({ inferredBy: "settled", confidence: 0.95 }),
        requestKey: "card-refresh-2",
      }).provenance,
    ).toMatchObject(
      Option.some({ cardTask: "settled", promptVersion: STRUCTURING_SETTLED_PROMPT_VERSION }),
    );
  });

  it("keeps a rules change free of card task provenance", () => {
    expect(
      refreshCause({
        change: changeOf({ cause: INFERENCE }),
        inferred: Option.some({ inferredBy: "rules", confidence: 1 }),
        requestKey: "card-refresh-3",
      }),
    ).toEqual({
      cause: "rules",
      provenance: Option.some({
        cardTaskRequestKey: null,
        cardTask: null,
        confidence: 1,
        promptVersion: null,
        rulesVersion: RULES_VERSION,
      }),
    });
    expect(
      refreshCause({
        change: changeOf({ cause: { _tag: "Reaction", atMs: 1, actorId: "kai" } }),
        inferred: Option.some({ inferredBy: "status", confidence: 0.8 }),
        requestKey: "card-refresh-4",
      }),
    ).toMatchObject({
      cause: "rules",
      provenance: Option.some({ cardTask: null, confidence: null }),
    });
  });
});
