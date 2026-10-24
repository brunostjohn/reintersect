import type { Act, StatusPhase } from "#contract/index";
import type { StatusEvidence } from "./evidence.ts";
import { Array, Duration } from "effect";
import { describe, expect, it } from "vitest";
import { initialStatus, replayStatus } from "./machine.ts";
import { DOING_EXPIRES_AFTER, QUIET_AFTER } from "./phases.ts";

const IDLE = Duration.toMillis(QUIET_AFTER);

const STALE = Duration.toMillis(DOING_EXPIRES_AFTER);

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
  phase: "discussing" | "waiting" | "agreed" | "doing" | "done",
  waitingOn: ReadonlyArray<string> = [],
): StatusEvidence => ({
  _tag: "Inference",
  atMs,
  evidenceAtMs: atMs,
  source: "chat",
  phase,
  waitingOn,
  waitingOnRoom: false,
  evidenceMessageIds: ["m1"],
  confidence: 0.9,
});

const agreedOnCall = (atMs: number): StatusEvidence => ({
  _tag: "Inference",
  atMs,
  evidenceAtMs: atMs,
  source: "call",
  phase: "agreed",
  waitingOn: [],
  waitingOnRoom: false,
  evidenceMessageIds: [],
  confidence: 1,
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

const sweep = (atMs: number): StatusEvidence => ({ _tag: "Sweep", atMs, engaged: true });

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
    trigger: "a discussing, waiting or agreed inference cannot leave Decided",
    evidence: [decision(1), inferred(2, "agreed")],
    phase: "decided",
  },
  {
    trigger: "Doing said in chat after a Decision",
    evidence: [decision(1), inferred(2, "doing")],
    phase: "doing",
  },
  {
    trigger: "Done said in chat in a Decided conversation",
    evidence: [decision(1), inferred(2, "done")],
    phase: "decided",
  },
  {
    trigger: "2 days without activity while Doing said in chat after a Decision",
    evidence: [decision(0), inferred(1, "doing"), sweep(STALE)],
    phase: "decided",
  },
  {
    trigger: "Doing said in chat after a Decision while work is open",
    evidence: [
      work(1, "linear", "started"),
      decision(2),
      inferred(3, "doing"),
      inferred(4, "done"),
    ],
    phase: "doing",
  },
  {
    trigger: "Done said in chat and acknowledged by someone else",
    evidence: [inferred(1, "done")],
    phase: "done",
  },
  { trigger: "Doing said in chat", evidence: [inferred(1, "doing")], phase: "doing" },
  {
    trigger: "Done said in chat after Doing said in chat",
    evidence: [inferred(1, "doing"), inferred(2, "done")],
    phase: "done",
  },
  {
    trigger: "Done said in chat while a PR keeps it Doing",
    evidence: [work(1, "pullRequest", "started"), inferred(2, "done")],
    phase: "doing",
  },
  {
    trigger: "Doing said in chat in a Done conversation",
    evidence: [inferred(1, "done"), inferred(2, "doing")],
    phase: "done",
  },
  {
    trigger: "an inference from the chat in a Quiet conversation",
    evidence: [sweep(IDLE), inferred(IDLE + 1, "waiting", ["kai"])],
    phase: "quiet",
  },
  {
    trigger: "a call's agreed item in a Quiet conversation",
    evidence: [sweep(IDLE), agreedOnCall(IDLE + 1)],
    phase: "agreed",
  },
  {
    trigger: "a sweep right after a call's agreed item woke a Quiet conversation",
    evidence: [sweep(IDLE), agreedOnCall(IDLE + 1), sweep(IDLE + 2)],
    phase: "agreed",
  },
  { trigger: "a run starts", evidence: [work(1, "agentRun", "started")], phase: "doing" },
  { trigger: "a PR opens", evidence: [work(1, "pullRequest", "started")], phase: "doing" },
  {
    trigger: "a Linear issue goes in progress",
    evidence: [work(1, "linear", "started")],
    phase: "doing",
  },
  {
    trigger: "a run that ships nothing succeeds",
    evidence: [work(1, "agentRun", "started"), work(2, "agentRun", "succeeded")],
    phase: "discussing",
  },
  {
    trigger: "a run succeeds with its pull request still open",
    evidence: [
      work(1, "agentRun", "started"),
      work(2, "pullRequest", "started", "pr-2"),
      work(3, "agentRun", "succeeded"),
    ],
    phase: "doing",
  },
  {
    trigger: "a run succeeds after its pull request merged",
    evidence: [
      work(1, "agentRun", "started"),
      work(2, "pullRequest", "started", "pr-2"),
      work(3, "pullRequest", "succeeded", "pr-2"),
      work(4, "agentRun", "succeeded"),
    ],
    phase: "done",
  },
  {
    trigger: "a run finishing with no matching start",
    evidence: [work(1, "agentRun", "succeeded")],
    phase: "discussing",
  },
  {
    trigger: "a run finishing with no matching start while other work is open",
    evidence: [work(1, "pullRequest", "started"), work(2, "agentRun", "succeeded")],
    phase: "doing",
  },
  {
    trigger: "a run that ships nothing in a Done conversation goes back to Done",
    evidence: [
      work(1, "pullRequest", "started"),
      work(2, "pullRequest", "succeeded"),
      work(3, "agentRun", "started"),
      work(4, "agentRun", "succeeded"),
    ],
    phase: "done",
  },
  {
    trigger: "a run that ships nothing in a Decided conversation goes back to Decided",
    evidence: [decision(1), work(2, "agentRun", "started"), work(3, "agentRun", "succeeded")],
    phase: "decided",
  },
  {
    trigger: "a run that ships nothing after an agreement goes to Discussing",
    evidence: [
      inferred(1, "agreed"),
      work(2, "agentRun", "started"),
      work(3, "agentRun", "succeeded"),
    ],
    phase: "discussing",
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
  {
    trigger: "a Done conversation stays Done however long it sits",
    evidence: [inferred(1, "done"), sweep(IDLE * 4)],
    phase: "done",
  },
  {
    trigger: "a Decided conversation stays Decided however long it sits",
    evidence: [decision(1), sweep(IDLE * 4)],
    phase: "decided",
  },
  { trigger: "just under 5 days idle", evidence: [sweep(IDLE - 1)], phase: "discussing" },
  {
    trigger: "2 days without activity while Doing",
    evidence: [work(0, "pullRequest", "started"), sweep(STALE)],
    phase: "discussing",
  },
  {
    trigger: "just under 2 days without activity while Doing",
    evidence: [work(0, "pullRequest", "started"), sweep(STALE - 1)],
    phase: "doing",
  },
  {
    trigger: "2 days without activity while Doing after a Decision",
    evidence: [decision(0), work(0, "agentRun", "started"), sweep(STALE)],
    phase: "decided",
  },
  {
    trigger: "a message keeps Doing from expiring",
    evidence: [work(0, "pullRequest", "started"), message(STALE - 1, "ada"), sweep(STALE)],
    phase: "doing",
  },
  {
    trigger: "5 days idle while Agreed",
    evidence: [inferred(0, "agreed"), sweep(IDLE)],
    phase: "quiet",
  },
  {
    trigger: "5 days idle while Done",
    evidence: [work(0, "pullRequest", "started"), work(0, "pullRequest", "succeeded"), sweep(IDLE)],
    phase: "done",
  },
  {
    trigger: "5 days idle while Decided",
    evidence: [decision(0), sweep(IDLE)],
    phase: "decided",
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
        source: "chat",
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
