import type { Act } from "#contract/index";
import type { StatusState } from "./types.ts";
import { Array, Duration, Either, Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  type InferenceEvidence,
  InferenceEvidenceSchema,
  type StatusEvidence,
} from "./evidence.ts";
import { applyStatusEvidence, foldStatusEvidence, initialStatus, replayStatus } from "./machine.ts";
import { DOING_EXPIRES_AFTER, QUIET_AFTER, QUIET_UNENGAGED_AFTER } from "./phases.ts";

const inference =
  (phase: InferenceEvidence["phase"]) =>
  (atMs: number, waitingOn: ReadonlyArray<string> = []): InferenceEvidence => ({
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

const discussing = inference("discussing");

const waitingFor = inference("waiting");

const waitingForAnswer = (atMs: number): StatusEvidence => ({
  ...inference("waiting")(atMs),
  waitingOnRoom: true,
});

const agreed = inference("agreed");

const saidDone = inference("done");

const saidDoing = inference("doing");

const agreedInChatCitingNothing = (atMs: number): InferenceEvidence => ({
  ...agreed(atMs),
  evidenceMessageIds: [],
  confidence: 1,
});

const agreedOnCall = (atMs: number): InferenceEvidence => ({
  ...agreedInChatCitingNothing(atMs),
  source: "call",
});

const said =
  (acts: ReadonlyArray<Act>) =>
  (atMs: number, authorId: string, addressedTo: ReadonlyArray<string> = []): StatusEvidence => ({
    _tag: "Message",
    atMs,
    authorId,
    acts,
    addressedTo,
  });

const message = said([]);

const question = said(["question"]);

const proposal = said(["proposal"]);

const work =
  (state: "started" | "succeeded" | "failed") =>
  (atMs: number, workId: string): StatusEvidence => ({
    _tag: "Work",
    atMs,
    workId,
    source: "pullRequest",
    state,
  });

const started = work("started");

const succeeded = work("succeeded");

const failed = work("failed");

const run =
  (state: "started" | "succeeded" | "failed") =>
  (atMs: number, workId: string): StatusEvidence => ({
    _tag: "Work",
    atMs,
    workId,
    source: "agentRun",
    state,
  });

const runStarted = run("started");

const runSucceeded = run("succeeded");

const override = (atMs: number, phase: StatusState["phase"]): StatusEvidence => ({
  _tag: "Override",
  atMs,
  actorId: "ada",
  phase,
  waitingOn: [],
});

const finalPhase = (evidence: ReadonlyArray<StatusEvidence>) =>
  Array.lastNonEmpty(replayStatus(initialStatus(0), evidence)).phase;

describe("waiting on", () => {
  it("sets waiting from inference and clears it when that person replies", () => {
    const states = replayStatus(initialStatus(0), [
      waitingFor(1000, ["kai"]),
      message(2000, "mira"),
      message(3000, "kai"),
    ]);

    expect(Array.map(states, ({ phase, waitingOn }) => [phase, waitingOn])).toEqual([
      ["discussing", []],
      ["waiting", ["kai"]],
      ["waiting", ["kai"]],
      ["discussing", []],
    ]);
  });

  it("clears on a reaction or a hand-off from the person", () => {
    const waiting = waitingFor(1000, ["kai", "theo"]);

    expect(
      finalPhase([
        waiting,
        { _tag: "Reaction", atMs: 2000, actorId: "kai" },
        { _tag: "Handoff", atMs: 3000, fromId: "theo", toIds: ["mira"] },
      ]),
    ).toBe("discussing");
  });

  it("ignores a waiting inference that names nobody", () => {
    expect(finalPhase([waitingFor(1000, [])])).toBe("discussing");
  });
});

describe("waiting for an answer from the room", () => {
  it("holds through messages and reactions until an inference clears it", () => {
    const states = replayStatus(initialStatus(0), [
      waitingForAnswer(1000),
      message(2000, "juno"),
      { _tag: "Reaction", atMs: 3000, actorId: "mira" },
      discussing(4000),
    ]);

    expect(Array.map(states, ({ phase, waitingOn }) => [phase, waitingOn])).toEqual([
      ["discussing", []],
      ["waiting", []],
      ["waiting", []],
      ["waiting", []],
      ["discussing", []],
    ]);
  });

  it("gives way to a person a later question names", () => {
    const final = Array.lastNonEmpty(
      replayStatus(initialStatus(0), [waitingForAnswer(1000), question(2000, "juno", ["kai"])]),
    );

    expect([final.phase, final.waitingOn]).toEqual(["waiting", ["kai"]]);
  });

  it("moves from a person to the room and back to discussing", () => {
    const states = replayStatus(initialStatus(0), [
      waitingFor(1000, ["kai"]),
      waitingForAnswer(2000),
      message(3000, "kai"),
      discussing(4000),
    ]);

    expect(Array.map(states, ({ phase, waitingOn }) => [phase, waitingOn])).toEqual([
      ["discussing", []],
      ["waiting", ["kai"]],
      ["waiting", []],
      ["waiting", []],
      ["discussing", []],
    ]);
  });
});

describe("event-only phases", () => {
  it("moves to doing on started work and to done when all work finishes", () => {
    const states = replayStatus(initialStatus(0), [
      started(1000, "run-1"),
      started(2000, "pr-1"),
      succeeded(3000, "run-1"),
      succeeded(4000, "pr-1"),
    ]);

    expect(Array.map(states, ({ phase }) => phase)).toEqual([
      "discussing",
      "doing",
      "doing",
      "doing",
      "done",
    ]);
  });

  it("falls back to discussing when the only work fails", () => {
    expect(finalPhase([started(1000, "run-1"), failed(2000, "run-1")])).toBe("discussing");
  });

  it("only reaches decided through a decision event", () => {
    expect(finalPhase([override(1000, "decided")])).toBe("discussing");
    expect(finalPhase([{ _tag: "DecisionPublished", atMs: 1000, decisionId: "d1" }])).toBe(
      "decided",
    );
  });

  it("never lets an inference out of doing, done or decided", () => {
    expect(finalPhase([started(1000, "run-1"), agreed(2000)])).toBe("doing");
    expect(finalPhase([started(1000, "run-1"), succeeded(2000, "run-1"), discussing(3000)])).toBe(
      "done",
    );
  });

  it("rejects inference phases the model may not produce", () => {
    const decode = Schema.decodeUnknownEither(InferenceEvidenceSchema);
    const base = {
      _tag: "Inference",
      atMs: 0,
      evidenceAtMs: 0,
      source: "chat",
      waitingOn: [],
      waitingOnRoom: false,
      evidenceMessageIds: [],
      confidence: 0.5,
    };

    expect(Either.isRight(decode({ ...base, phase: "agreed" }))).toBe(true);
    expect(Either.isRight(decode({ ...base, phase: "doing" }))).toBe(true);
    expect(Either.isRight(decode({ ...base, phase: "done" }))).toBe(true);
    expect(Either.isLeft(decode({ ...base, phase: "decided" }))).toBe(true);
    expect(Either.isLeft(decode({ ...base, phase: "quiet" }))).toBe(true);
    expect(Either.isRight(decode({ ...base, phase: "agreed", source: "call" }))).toBe(true);
    expect(Either.isLeft(decode({ ...base, phase: "agreed", source: "rules" }))).toBe(true);
  });
});

describe("done and doing said in chat", () => {
  it("moves an open conversation to Done or Doing", () => {
    expect(finalPhase([saidDone(1000)])).toBe("done");
    expect(finalPhase([agreed(1000), saidDoing(2000)])).toBe("doing");
    expect(finalPhase([waitingFor(1000, ["kai"]), saidDone(2000)])).toBe("done");
  });

  it("takes a chat Doing to Done, and holds it against any other inference", () => {
    expect(finalPhase([saidDoing(1000), saidDone(2000)])).toBe("done");
    expect(finalPhase([saidDoing(1000), discussing(2000)])).toBe("doing");
    expect(finalPhase([saidDoing(1000), waitingFor(2000, ["kai"])])).toBe("doing");
  });

  it("never overrides work-driven Doing or Done", () => {
    expect(finalPhase([started(1000, "pr-1"), saidDone(2000)])).toBe("doing");
    expect(finalPhase([runStarted(1000, "run-1"), saidDone(2000)])).toBe("doing");
    expect(finalPhase([saidDoing(1000), started(2000, "pr-1"), saidDone(3000)])).toBe("doing");
    expect(finalPhase([started(1000, "pr-1"), succeeded(2000, "pr-1"), saidDoing(3000)])).toBe(
      "done",
    );
  });

  it("moves Decided to Doing when someone says they're on it, and nothing else leaves it", () => {
    const decision: StatusEvidence = { _tag: "DecisionPublished", atMs: 1000, decisionId: "d1" };
    const doing = Array.lastNonEmpty(replayStatus(initialStatus(0), [decision, saidDoing(2000)]));

    expect([doing.phase, doing.saidInChat, doing.decided]).toEqual(["doing", true, true]);
    expect(finalPhase([decision, saidDone(2000)])).toBe("decided");
    expect(finalPhase([decision, agreed(2000)])).toBe("decided");
    expect(finalPhase([decision, saidDoing(2000), discussing(3000)])).toBe("doing");
    expect(finalPhase([decision, saidDoing(2000), saidDone(3000)])).toBe("done");
    expect(
      finalPhase([
        decision,
        saidDoing(2000),
        { _tag: "Sweep", atMs: 1000 + Duration.toMillis(DOING_EXPIRES_AFTER), engaged: true },
      ]),
    ).toBe("decided");
  });

  it("never overrides work-driven Doing after a Decision, or a newer person-set status", () => {
    const decision: StatusEvidence = { _tag: "DecisionPublished", atMs: 2000, decisionId: "d1" };

    expect(finalPhase([started(1000, "pr-1"), decision, saidDoing(3000), saidDone(4000)])).toBe(
      "doing",
    );
    expect(finalPhase([decision, override(4000, "discussing"), saidDoing(3000)])).toBe(
      "discussing",
    );
    expect(finalPhase([decision, override(3000, "decided"), saidDoing(4000)])).toBe("doing");
  });

  it("keeps a chat Done until a question or proposal reopens it", () => {
    expect(finalPhase([saidDone(1000), saidDoing(2000)])).toBe("done");
    expect(finalPhase([saidDone(1000), discussing(2000)])).toBe("done");
    expect(finalPhase([saidDone(1000), message(2000, "ada")])).toBe("done");
    expect(finalPhase([saidDone(1000), question(2000, "ada")])).toBe("discussing");
  });

  it("yields a person's status only to newer evidence", () => {
    expect(finalPhase([override(1000, "doing"), saidDone(2000)])).toBe("done");
    expect(finalPhase([override(3000, "discussing"), saidDone(2000)])).toBe("discussing");
  });
});

describe("an unengaged conversation", () => {
  const fadeAfter = Duration.toMillis(QUIET_UNENGAGED_AFTER);
  const sweep = (atMs: number, engaged: boolean): StatusEvidence => ({
    _tag: "Sweep",
    atMs,
    engaged,
  });

  it("goes Quiet after three idle days in Discussing", () => {
    expect(finalPhase([message(1000, "ada"), sweep(1000 + fadeAfter, false)])).toBe("quiet");
    expect(finalPhase([message(1000, "ada"), sweep(1000 + fadeAfter - 1, false)])).toBe(
      "discussing",
    );
  });

  it("keeps an engaged Discussing until the usual five days", () => {
    expect(finalPhase([message(1000, "ada"), sweep(1000 + fadeAfter, true)])).toBe("discussing");
    expect(
      finalPhase([message(1000, "ada"), sweep(1000 + Duration.toMillis(QUIET_AFTER), true)]),
    ).toBe("quiet");
  });

  it("never fades early while waiting on someone or agreed", () => {
    expect(finalPhase([waitingFor(1000, ["kai"]), sweep(1000 + fadeAfter, false)])).toBe("waiting");
    expect(finalPhase([agreed(1000), sweep(1000 + fadeAfter, false)])).toBe("agreed");
  });
});

describe("a Quiet conversation", () => {
  const later = Duration.toMillis(QUIET_AFTER) + 1;

  it("never wakes on an inference from the chat, only on a message", () => {
    expect(
      finalPhase([{ _tag: "Sweep", atMs: later, engaged: true }, waitingFor(later + 1, ["kai"])]),
    ).toBe("quiet");
    expect(finalPhase([{ _tag: "Sweep", atMs: later, engaged: true }, saidDone(later + 1)])).toBe(
      "quiet",
    );
    expect(finalPhase([{ _tag: "Sweep", atMs: later, engaged: true }, agreed(later + 1)])).toBe(
      "quiet",
    );
    expect(
      finalPhase([
        { _tag: "Sweep", atMs: later, engaged: true },
        agreedInChatCitingNothing(later + 1),
      ]),
    ).toBe("quiet");
    expect(
      finalPhase([
        { _tag: "Sweep", atMs: later, engaged: true },
        message(later + 1, "ada"),
        waitingFor(later + 2, ["kai"]),
      ]),
    ).toBe("waiting");
  });

  it("wakes to Agreed on a call's agreed item, counted as activity", () => {
    const quietAfter = Duration.toMillis(QUIET_AFTER);

    expect(
      finalPhase([{ _tag: "Sweep", atMs: later, engaged: true }, agreedOnCall(later + 1)]),
    ).toBe("agreed");
    expect(
      finalPhase([agreedOnCall(quietAfter - 10), { _tag: "Sweep", atMs: later, engaged: true }]),
    ).toBe("agreed");
    expect(
      finalPhase([agreed(quietAfter - 10), { _tag: "Sweep", atMs: later, engaged: true }]),
    ).toBe("quiet");
    expect(
      finalPhase([
        { _tag: "Sweep", atMs: later, engaged: true },
        agreedOnCall(later + 1),
        { _tag: "Sweep", atMs: later + 2, engaged: true },
      ]),
    ).toBe("agreed");
    expect(
      finalPhase([
        { _tag: "Sweep", atMs: later, engaged: true },
        agreedOnCall(later + 1),
        { _tag: "Sweep", atMs: later + 1 + quietAfter, engaged: true },
      ]),
    ).toBe("quiet");
  });
});

describe("reopening", () => {
  it("reopens done on a question or proposal, not on a plain message", () => {
    const done = [started(1000, "run-1"), succeeded(2000, "run-1")];

    expect(finalPhase([...done, message(3000, "ada")])).toBe("done");
    expect(finalPhase([...done, question(3000, "ada")])).toBe("discussing");
  });

  it("goes quiet after five idle days only from an open phase, and wakes on a message", () => {
    const later = Duration.toMillis(QUIET_AFTER) + 1;
    const done = [started(0, "pr-1"), succeeded(0, "pr-1")];
    const decided: StatusEvidence = { _tag: "DecisionPublished", atMs: 0, decisionId: "d1" };

    expect(finalPhase([{ _tag: "Sweep", atMs: later, engaged: true }])).toBe("quiet");
    expect(finalPhase([agreed(0), { _tag: "Sweep", atMs: later, engaged: true }])).toBe("quiet");
    expect(finalPhase([...done, { _tag: "Sweep", atMs: later, engaged: true }])).toBe("done");
    expect(finalPhase([decided, { _tag: "Sweep", atMs: later, engaged: true }])).toBe("decided");
    expect(
      finalPhase([{ _tag: "Sweep", atMs: later, engaged: true }, message(later + 1, "ada")]),
    ).toBe("discussing");
    expect(finalPhase([{ _tag: "Sweep", atMs: later - 2, engaged: true }])).toBe("discussing");
  });
});

describe("a finished run", () => {
  it("stays Doing while its pull request is open and reaches Done only when that merges", () => {
    const states = replayStatus(initialStatus(0), [
      runStarted(1000, "run-1"),
      started(2000, "pr-1"),
      runSucceeded(3000, "run-1"),
      succeeded(4000, "pr-1"),
    ]);

    expect(Array.map(states, ({ phase }) => phase)).toEqual([
      "discussing",
      "doing",
      "doing",
      "doing",
      "done",
    ]);
  });

  it("returns to the phase before the run when it ships nothing", () => {
    const done = [started(1000, "pr-1"), succeeded(2000, "pr-1")];

    expect(finalPhase([runStarted(1000, "run-1"), runSucceeded(2000, "run-1")])).toBe("discussing");
    expect(finalPhase([...done, runStarted(3000, "run-1"), runSucceeded(4000, "run-1")])).toBe(
      "done",
    );
    expect(finalPhase([agreed(1000), runStarted(2000, "run-1"), runSucceeded(3000, "run-1")])).toBe(
      "discussing",
    );
  });

  it("never reaches Done on a finish without a matching start", () => {
    const transition = applyStatusEvidence(initialStatus(0), runSucceeded(1000, "run-1"));

    expect(transition.change).toEqual(Option.none());
    expect(finalPhase([started(1000, "pr-1"), runSucceeded(2000, "run-1")])).toBe("doing");
  });
});

describe("an idle Doing", () => {
  const stale = Duration.toMillis(DOING_EXPIRES_AFTER);

  it("goes back to Discussing after two days without run, pull request or message activity", () => {
    const states = replayStatus(initialStatus(0), [
      runStarted(1000, "run-1"),
      { _tag: "Sweep", atMs: 1000 + stale, engaged: true },
    ]);
    const last = Array.lastNonEmpty(states);

    expect(last.phase).toBe("discussing");
    expect(last.openWork).toEqual([]);
    expect(
      finalPhase([runStarted(1000, "run-1"), { _tag: "Sweep", atMs: stale, engaged: true }]),
    ).toBe("doing");
  });

  it("counts newer work and messages as activity", () => {
    expect(
      finalPhase([
        runStarted(1000, "run-1"),
        started(stale, "pr-1"),
        { _tag: "Sweep", atMs: 1000 + stale, engaged: true },
      ]),
    ).toBe("doing");
    expect(
      finalPhase([
        runStarted(1000, "run-1"),
        message(stale, "ada"),
        { _tag: "Sweep", atMs: 1000 + stale, engaged: true },
      ]),
    ).toBe("doing");
  });
});

describe("message evidence", () => {
  const done = [started(1000, "pr-1"), succeeded(2000, "pr-1")];

  it("reopens a machine-set Done on a question and waits on the person asked", () => {
    const states = replayStatus(initialStatus(0), [
      ...done,
      message(3000, "ada"),
      question(4000, "ada", ["kai"]),
      message(5000, "kai"),
    ]);

    expect(Array.map(Array.drop(states, 3), ({ phase, waitingOn }) => [phase, waitingOn])).toEqual([
      ["done", []],
      ["waiting", ["kai"]],
      ["discussing", []],
    ]);
  });

  it("reopens on a proposal without waiting on anyone", () => {
    expect(finalPhase([...done, proposal(3000, "ada", ["kai"])])).toBe("discussing");
  });

  it("wakes a Quiet conversation on any message", () => {
    const later = Duration.toMillis(QUIET_AFTER) + 1;

    expect(
      finalPhase([{ _tag: "Sweep", atMs: later, engaged: true }, message(later + 1, "ada")]),
    ).toBe("discussing");
  });

  it("never waits on the author or out of an event phase", () => {
    expect(finalPhase([question(1000, "ada", ["ada"])])).toBe("discussing");
    expect(finalPhase([agreed(1000), question(2000, "ada", ["ada"])])).toBe("agreed");
    expect(finalPhase([started(1000, "run-1"), question(2000, "ada", ["kai"])])).toBe("doing");
  });

  it("only lets messages newer than a person's status move it", () => {
    const personDone = applyStatusEvidence(initialStatus(0), override(5000, "done")).state;

    expect(foldStatusEvidence(personDone, [question(4000, "ada", ["kai"])]).change).toEqual(
      Option.none(),
    );
    expect(
      Option.map(
        foldStatusEvidence(personDone, [question(6000, "ada", ["kai"])]).change,
        ({ from, to, waitingOn, setBy }) => ({ from, to, waitingOn, setBy }),
      ),
    ).toEqual(Option.some({ from: "done", to: "waiting", waitingOn: ["kai"], setBy: "machine" }));
  });

  it("reports one net change across a run of evidence", () => {
    const fold = foldStatusEvidence(initialStatus(0), [
      question(1000, "ada", ["kai"]),
      message(2000, "kai"),
    ]);

    expect(fold.change).toEqual(Option.none());
    expect(fold.state.lastActivityAtMs).toBe(2000);
    expect(
      Option.map(
        foldStatusEvidence(initialStatus(0), [question(1000, "ada", ["kai"])]).change,
        ({ from, to, waitingOn }) => ({ from, to, waitingOn }),
      ),
    ).toEqual(Option.some({ from: "discussing", to: "waiting", waitingOn: ["kai"] }));
  });
});

describe("an agreement through a Waiting on", () => {
  const phases = (evidence: ReadonlyArray<StatusEvidence>) =>
    Array.map(Array.drop(replayStatus(initialStatus(0), evidence), 1), ({ phase, waitingOn }) => [
      phase,
      waitingOn,
    ]);

  it("waits on the person asked and returns to agreed when they answer", () => {
    expect(
      phases([agreed(1000), question(2000, "theo", ["ada"]), said(["answer"])(3000, "ada")]),
    ).toEqual([
      ["agreed", []],
      ["waiting", ["ada"]],
      ["agreed", []],
    ]);
  });

  it("stays waiting while others talk and returns once everyone asked has answered", () => {
    expect(
      phases([
        agreed(1000),
        question(2000, "theo", ["ada", "kai"]),
        message(3000, "mira"),
        { _tag: "Reaction", atMs: 4000, actorId: "ada" },
        { _tag: "Handoff", atMs: 5000, fromId: "kai", toIds: ["juno"] },
      ]),
    ).toEqual([
      ["agreed", []],
      ["waiting", ["ada", "kai"]],
      ["waiting", ["ada", "kai"]],
      ["waiting", ["kai"]],
      ["agreed", []],
    ]);
  });

  it("goes to discussing when the person asked pushes back", () => {
    expect(
      finalPhase([
        agreed(1000),
        question(2000, "theo", ["ada"]),
        said(["disagreement"])(3000, "ada"),
      ]),
    ).toBe("discussing");
    expect(
      finalPhase([
        agreed(1000),
        question(2000, "theo", ["ada"]),
        said(["agreement", "disagreement"])(3000, "ada"),
      ]),
    ).toBe("agreed");
  });

  it("goes to discussing after a new open proposal or an agreement check that reopens it", () => {
    expect(
      finalPhase([
        agreed(1000),
        question(2000, "theo", ["ada"]),
        proposal(3000, "kai"),
        message(4000, "ada"),
      ]),
    ).toBe("discussing");
    expect(
      finalPhase([
        agreed(1000),
        question(2000, "theo", ["ada"]),
        discussing(3000),
        message(4000, "ada"),
      ]),
    ).toBe("discussing");
  });

  it("keeps the agreement through a model read of Waiting on and a person's Waiting on", () => {
    expect(finalPhase([agreed(1000), waitingFor(2000, ["ada"]), message(3000, "ada")])).toBe(
      "agreed",
    );
    expect(
      finalPhase([
        agreed(1000),
        { _tag: "Override", atMs: 2000, actorId: "theo", phase: "waiting", waitingOn: ["ada"] },
        message(3000, "ada"),
      ]),
    ).toBe("agreed");
  });

  it("forgets the agreement once the conversation leaves Agreed and Waiting on", () => {
    expect(
      finalPhase([
        agreed(1000),
        override(2000, "discussing"),
        question(3000, "theo", ["ada"]),
        message(4000, "ada"),
      ]),
    ).toBe("discussing");
    expect(
      finalPhase([
        agreed(1000),
        started(2000, "pr-1"),
        succeeded(3000, "pr-1"),
        question(4000, "theo", ["ada"]),
        message(5000, "ada"),
      ]),
    ).toBe("discussing");
  });

  it("leaves Decided and Doing alone on a question", () => {
    const published: StatusEvidence = { _tag: "DecisionPublished", atMs: 2000, decisionId: "d1" };

    expect(finalPhase([agreed(1000), published, question(3000, "theo", ["ada"])])).toBe("decided");
    expect(
      finalPhase([agreed(1000), started(2000, "run-1"), question(3000, "theo", ["ada"])]),
    ).toBe("doing");
  });
});

describe("person overrides", () => {
  it("records a person-set status with its own history row", () => {
    const transition = applyStatusEvidence(initialStatus(0), override(1000, "agreed"));

    expect(transition.state.setBy).toBe("person");
    expect(Option.map(transition.change, ({ from, to, setBy }) => ({ from, to, setBy }))).toEqual(
      Option.some({ from: "discussing", to: "agreed", setBy: "person" }),
    );
  });

  it("ignores evidence older than the override", () => {
    const stale: StatusEvidence = {
      _tag: "Inference",
      atMs: 5000,
      evidenceAtMs: 900,
      source: "chat",
      phase: "discussing",
      waitingOn: [],
      waitingOnRoom: false,
      evidenceMessageIds: ["m1"],
      confidence: 0.9,
    };

    expect(finalPhase([override(1000, "agreed"), stale])).toBe("agreed");
  });

  it("yields to newer text evidence, even out of an event-only phase", () => {
    expect(finalPhase([override(1000, "done"), discussing(2000)])).toBe("discussing");
  });

  it("yields to newer events", () => {
    expect(finalPhase([override(1000, "agreed"), started(2000, "run-1")])).toBe("doing");
  });

  it("still tracks open work from stale events", () => {
    const states = replayStatus(initialStatus(0), [
      started(500, "run-1"),
      override(1000, "discussing"),
      started(900, "pr-1"),
      succeeded(2000, "run-1"),
    ]);
    const last = Array.lastNonEmpty(states);

    expect(last.openWork).toEqual(["pr-1"]);
    expect(last.phase).toBe("doing");
  });
});
