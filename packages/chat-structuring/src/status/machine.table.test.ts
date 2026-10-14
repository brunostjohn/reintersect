import type { Act, StatusPhase } from "#contract/index";
import type { StatusEvidence } from "./evidence.ts";
import { Array, Duration } from "effect";
import { describe, expect, it } from "vitest";
import { initialStatus, replayStatus } from "./machine.ts";
import { QUIET_AFTER } from "./phases.ts";

const IDLE = Duration.toMillis(QUIET_AFTER);

const message = (
  atMs: number,
  authorId: string,
  acts: ReadonlyArray<Act> = ["other"],
  addressedTo: ReadonlyArray<string> = [],
): StatusEvidence => ({
  _tag: "Message",
  atMs,
  authorId,
  acts,
  addressedTo,
});

const inferred = (
  atMs: number,
  phase: "discussing" | "waiting" | "agreed",
  waitingOn: ReadonlyArray<string> = [],
): StatusEvidence => ({
  _tag: "Inference",
  atMs,
  evidenceAtMs: atMs,
  phase,
  waitingOn,
  waitingOnRoom: false,
  evidenceMessageIds: ["m1"],
  confidence: 0.9,
});

const work = (
  atMs: number,
  source: "agentRun" | "pullRequest" | "linear",
  state: "started" | "succeeded" | "failed",
  workId = `${source}-1`,
): StatusEvidence => ({ _tag: "Work", atMs, workId, source, state });

const decision = (atMs: number): StatusEvidence => ({
  _tag: "DecisionPublished",
  atMs,
  decisionId: "d1",
});

const override = (
  atMs: number,
  phase: StatusPhase,
  waitingOn: ReadonlyArray<string> = [],
): StatusEvidence => ({ _tag: "Override", atMs, actorId: "ada", phase, waitingOn });

const sweep = (atMs: number): StatusEvidence => ({ _tag: "Sweep", atMs });

interface Row {
  readonly trigger: string;
  readonly evidence: ReadonlyArray<StatusEvidence>;
  readonly phase: StatusPhase;
  readonly waitingOn?: ReadonlyArray<string>;
}

const ROWS: ReadonlyArray<Row> = [
  { trigger: "a Decision publishes", evidence: [decision(1)], phase: "decided" },
  {
    trigger: "a Decision publishes while work is open (decided, still doing)",
    evidence: [work(1, "linear", "started"), decision(2)],
    phase: "doing",
  },
  {
    trigger: "a person cannot set Decided without a Decision",
    evidence: [override(1, "decided")],
    phase: "discussing",
  },
  {
    trigger: "a model inference cannot reach Decided, Doing, Done or Quiet",
    evidence: [decision(1), inferred(2, "agreed")],
    phase: "decided",
  },
  { trigger: "a run starts", evidence: [work(1, "agentRun", "started")], phase: "doing" },
  { trigger: "a PR opens", evidence: [work(1, "pullRequest", "started")], phase: "doing" },
  {
    trigger: "a Linear issue goes in progress",
    evidence: [work(1, "linear", "started")],
    phase: "doing",
  },
  {
    trigger: "a run succeeds",
    evidence: [work(1, "agentRun", "started"), work(2, "agentRun", "succeeded")],
    phase: "done",
  },
  {
    trigger: "a PR merges",
    evidence: [work(1, "pullRequest", "started"), work(2, "pullRequest", "succeeded")],
    phase: "done",
  },
  {
    trigger: "a Linear issue is done",
    evidence: [work(1, "linear", "started"), work(2, "linear", "succeeded")],
    phase: "done",
  },
  {
    trigger: "work finishing while other work is open stays Doing",
    evidence: [
      work(1, "agentRun", "started"),
      work(2, "pullRequest", "started", "pr-2"),
      work(3, "agentRun", "succeeded"),
    ],
    phase: "doing",
  },
  {
    trigger: "work after a Decision goes back to Decided when it fails",
    evidence: [decision(1), work(2, "agentRun", "started"), work(3, "agentRun", "failed")],
    phase: "decided",
  },
  { trigger: "5 days idle", evidence: [sweep(IDLE)], phase: "quiet" },
  { trigger: "just under 5 days idle", evidence: [sweep(IDLE - 1)], phase: "discussing" },
  {
    trigger: "5 days idle while Doing",
    evidence: [work(0, "pullRequest", "started"), sweep(IDLE)],
    phase: "doing",
  },
  {
    trigger: "5 days idle while Waiting on someone",
    evidence: [inferred(0, "waiting", ["kai"]), sweep(IDLE)],
    phase: "quiet",
    waitingOn: [],
  },
  {
    trigger: "a message in a Quiet conversation",
    evidence: [sweep(IDLE), message(IDLE + 1, "ada")],
    phase: "discussing",
  },
  {
    trigger: "a question in a Done conversation",
    evidence: [
      work(1, "pullRequest", "started"),
      work(2, "pullRequest", "succeeded"),
      message(3, "ada", ["question"]),
    ],
    phase: "discussing",
  },
  {
    trigger: "a proposal in a Done conversation",
    evidence: [
      work(1, "pullRequest", "started"),
      work(2, "pullRequest", "succeeded"),
      message(3, "ada", ["proposal"]),
    ],
    phase: "discussing",
  },
  {
    trigger: "a plain message in a Done conversation",
    evidence: [
      work(1, "pullRequest", "started"),
      work(2, "pullRequest", "succeeded"),
      message(3, "ada"),
    ],
    phase: "done",
  },
  {
    trigger: "X replies",
    evidence: [inferred(1, "waiting", ["kai"]), message(2, "kai", ["answer"])],
    phase: "discussing",
    waitingOn: [],
  },
  {
    trigger: "X reacts",
    evidence: [inferred(1, "waiting", ["kai"]), { _tag: "Reaction", atMs: 2, actorId: "kai" }],
    phase: "discussing",
    waitingOn: [],
  },
  {
    trigger: "X hands off",
    evidence: [
      inferred(1, "waiting", ["kai"]),
      { _tag: "Handoff", atMs: 2, fromId: "kai", toIds: ["mira"] },
    ],
    phase: "discussing",
    waitingOn: [],
  },
  {
    trigger: "someone else replying leaves Waiting on X",
    evidence: [inferred(1, "waiting", ["kai", "theo"]), message(2, "theo")],
    phase: "waiting",
    waitingOn: ["kai"],
  },
  {
    trigger: "a person override holds against older evidence",
    evidence: [
      override(10, "agreed"),
      {
        _tag: "Inference",
        atMs: 11,
        evidenceAtMs: 5,
        phase: "discussing",
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: ["m1"],
        confidence: 0.9,
      },
    ],
    phase: "agreed",
  },
  {
    trigger: "a person override yields to newer text evidence",
    evidence: [override(10, "agreed"), inferred(11, "discussing")],
    phase: "discussing",
  },
  {
    trigger: "a person override yields to a newer event",
    evidence: [override(10, "discussing"), work(11, "pullRequest", "started")],
    phase: "doing",
  },
  {
    trigger: "a person's Waiting on X clears when X replies",
    evidence: [override(10, "waiting", ["kai"]), message(11, "kai")],
    phase: "discussing",
    waitingOn: [],
  },
  {
    trigger: "a question to X",
    evidence: [message(1, "ada", ["question"], ["kai"])],
    phase: "waiting",
    waitingOn: ["kai"],
  },
  {
    trigger: "a question to X in a Done conversation",
    evidence: [
      work(1, "pullRequest", "started"),
      work(2, "pullRequest", "succeeded"),
      message(3, "ada", ["question"], ["kai"]),
    ],
    phase: "waiting",
    waitingOn: ["kai"],
  },
  {
    trigger: "a question to X while Doing",
    evidence: [work(1, "agentRun", "started"), message(2, "ada", ["question"], ["kai"])],
    phase: "doing",
    waitingOn: [],
  },
  {
    trigger: "a plain message naming X",
    evidence: [message(1, "ada", ["status_update"], ["kai"])],
    phase: "discussing",
    waitingOn: [],
  },
  {
    trigger: "a person override holds against an older question",
    evidence: [override(10, "done"), message(9, "ada", ["question"], ["kai"])],
    phase: "done",
    waitingOn: [],
  },
  {
    trigger: "a person override yields to a newer question",
    evidence: [override(10, "done"), message(11, "ada", ["question"], ["kai"])],
    phase: "waiting",
    waitingOn: ["kai"],
  },
  {
    trigger: "a question to X in an Agreed conversation",
    evidence: [inferred(1, "agreed"), message(2, "ada", ["question"], ["kai"])],
    phase: "waiting",
    waitingOn: ["kai"],
  },
  {
    trigger: "X answers in an Agreed conversation",
    evidence: [
      inferred(1, "agreed"),
      message(2, "ada", ["question"], ["kai"]),
      message(3, "kai", ["answer"]),
    ],
    phase: "agreed",
    waitingOn: [],
  },
  {
    trigger: "X reacts in an Agreed conversation",
    evidence: [
      inferred(1, "agreed"),
      message(2, "ada", ["request"], ["kai"]),
      { _tag: "Reaction", atMs: 3, actorId: "kai" },
    ],
    phase: "agreed",
  },
  {
    trigger: "X hands off in an Agreed conversation",
    evidence: [
      inferred(1, "agreed"),
      message(2, "ada", ["question"], ["kai"]),
      { _tag: "Handoff", atMs: 3, fromId: "kai", toIds: ["mira"] },
    ],
    phase: "agreed",
  },
  {
    trigger: "X pushes back in an Agreed conversation",
    evidence: [
      inferred(1, "agreed"),
      message(2, "ada", ["question"], ["kai"]),
      message(3, "kai", ["disagreement"]),
    ],
    phase: "discussing",
  },
  {
    trigger: "a new open proposal while Waiting on X in an Agreed conversation",
    evidence: [
      inferred(1, "agreed"),
      message(2, "ada", ["question"], ["kai"]),
      message(3, "theo", ["proposal"]),
      message(4, "kai", ["answer"]),
    ],
    phase: "discussing",
  },
  {
    trigger: "the agreement check reopens while Waiting on X",
    evidence: [
      inferred(1, "agreed"),
      message(2, "ada", ["question"], ["kai"]),
      inferred(3, "discussing"),
      message(4, "kai", ["answer"]),
    ],
    phase: "discussing",
  },
  {
    trigger: "a question to X in a Decided conversation",
    evidence: [inferred(1, "agreed"), decision(2), message(3, "ada", ["question"], ["kai"])],
    phase: "decided",
    waitingOn: [],
  },
  {
    trigger: "a question to X while Doing after an agreement",
    evidence: [
      inferred(1, "agreed"),
      work(2, "agentRun", "started"),
      message(3, "ada", ["question"], ["kai"]),
    ],
    phase: "doing",
    waitingOn: [],
  },
  {
    trigger: "X answers a question that reopened Done after an agreement",
    evidence: [
      inferred(1, "agreed"),
      work(2, "pullRequest", "started"),
      work(3, "pullRequest", "succeeded"),
      message(4, "ada", ["question"], ["kai"]),
      message(5, "kai", ["answer"]),
    ],
    phase: "discussing",
  },
];

describe("state machine table (plan: State machine)", () => {
  it.each(ROWS)("$trigger -> $phase", ({ evidence, phase, waitingOn }) => {
    const final = Array.lastNonEmpty(replayStatus(initialStatus(0), evidence));

    expect(final.phase).toBe(phase);
    if (waitingOn !== undefined) expect(final.waitingOn).toEqual(waitingOn);
  });
});
