import type { SettledOutput, SettledProposal } from "@reintersect/chat-structuring/contract";
import type { CardTaskAttempt } from "#circleChat/cards/task";
import type { LoggedCardRun } from "#circleChat/cards/tasks";
import type { CardTaskKind } from "#circleChat/cards/types";
import { describe, expect, it } from "@effect/vitest";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { Option } from "effect";
import { cardTaskOutcomes, cardTaskRows, overriddenTasks } from "#circleChat/cards/logRows";
import { DEFAULT_TASK_ROUTES } from "#circleChat/route/config";

const SHIP_FRIDAY: SettledProposal = {
  proposalId: "m1",
  kind: "plan",
  commits: true,
  acceptanceIds: ["m2"],
  objectionIds: [],
  statement: "Ship on Friday",
};

const SETTLED: SettledOutput = { proposals: [SHIP_FRIDAY] };

const FIRST_ANSWER = { proposals: [{ ...SHIP_FRIDAY, acceptanceIds: ["m9"] }] };

const UNKNOWN_MESSAGE =
  "A proposalId, acceptanceIds or objectionIds entry isn't a message id from the transcript";

const STATUS = {
  statusId: "discussing",
  waitingOn: [],
  waitingOnRoom: false,
  evidenceMessageIds: [],
  confidence: 0.7,
};

const attempt = (output: unknown): CardTaskAttempt<unknown> => ({
  route: DEFAULT_TASK_ROUTES.settled,
  output: Option.some(output),
  first: Option.some(FIRST_ANSWER),
  firstProblems: [UNKNOWN_MESSAGE],
  last: Option.some(output),
  repaired: true,
  problems: [],
  costUsd: Option.some(0.002),
  latencyMs: 120,
  fallbackReason: Option.none(),
});

const SETTLED_RUN: LoggedCardRun<unknown> = {
  task: "settled",
  promptVersion: "test",
  input: { ask: { trigger: "candidate", atMs: 1, heardThroughMs: 1 } },
  run: { primary: Option.some(attempt(SETTLED)), shadow: Option.none() },
};

const CONTEXT = { teamId: "team", postId: "post", requestKey: "refresh", revision: 4 };

describe("cardTaskRows", () => {
  it("logs the rules version, the first answer, its problems and the repair", () => {
    const [row] = cardTaskRows(CONTEXT, SETTLED_RUN);

    expect(row).toMatchObject({
      rulesVersion: RULES_VERSION,
      firstOutput: JSON.stringify(FIRST_ANSWER),
      firstProblems: [UNKNOWN_MESSAGE],
      output: JSON.stringify(SETTLED),
      problems: [],
      repaired: true,
      outcome: "logged",
      fallbackReason: null,
    });
  });
});

const runOf = (task: CardTaskKind): LoggedCardRun<unknown> => ({ ...SETTLED_RUN, task });

describe("overriddenTasks", () => {
  it("flags a status answer the card did not end on", () => {
    expect(
      overriddenTasks({
        status: Option.some(STATUS),
        settled: Option.none(),
        agreed: false,
        statusSet: DEFAULT_STATUS_SET,
        finalPhase: "agreed",
        agreementHeld: false,
      }),
    ).toEqual(["status"]);
  });

  it("flags a status answer the request close dropped, even on the phase the card ended on", () => {
    expect(
      overriddenTasks({
        status: Option.some(STATUS),
        settled: Option.none(),
        agreed: false,
        statusSet: DEFAULT_STATUS_SET,
        finalPhase: "discussing",
        agreementHeld: false,
        statusDropped: true,
      }),
    ).toEqual(["status"]);
  });

  it("keeps a status answer the card ended on", () => {
    expect(
      overriddenTasks({
        status: Option.some(STATUS),
        settled: Option.none(),
        agreed: false,
        statusSet: DEFAULT_STATUS_SET,
        finalPhase: "discussing",
        agreementHeld: false,
      }),
    ).toEqual([]);
  });

  it("flags a settled answer the code gate agreed on when the card never held the agreement", () => {
    expect(
      overriddenTasks({
        status: Option.none(),
        settled: Option.some(SETTLED),
        agreed: true,
        statusSet: DEFAULT_STATUS_SET,
        finalPhase: "discussing",
        agreementHeld: false,
      }),
    ).toEqual(["settled"]);
  });

  it("keeps a settled answer whose agreement the card holds", () => {
    expect(
      overriddenTasks({
        status: Option.none(),
        settled: Option.some(SETTLED),
        agreed: true,
        statusSet: DEFAULT_STATUS_SET,
        finalPhase: "agreed",
        agreementHeld: true,
      }),
    ).toEqual([]);
  });

  it("keeps a settled answer whose named proposal the code gate turned down, or that names none", () => {
    expect(
      overriddenTasks({
        status: Option.none(),
        settled: Option.some(SETTLED),
        agreed: false,
        statusSet: DEFAULT_STATUS_SET,
        finalPhase: "discussing",
        agreementHeld: false,
      }),
    ).toEqual([]);
    expect(
      overriddenTasks({
        status: Option.none(),
        settled: Option.some({ proposals: [] }),
        agreed: false,
        statusSet: DEFAULT_STATUS_SET,
        finalPhase: "discussing",
        agreementHeld: false,
      }),
    ).toEqual([]);
  });
});

const cardAt = (revision: number, whereStands: string | null = "Shipping Friday") =>
  Option.some({
    revision,
    titleSource: "machine" as const,
    titleText: "Launch",
    whereStands,
    lineShown: true,
    openQuestions: [],
    engaged: false,
  });

describe("cardTaskOutcomes", () => {
  it("gives overridden answers their own outcome and leaves the rest applied", () => {
    expect(
      cardTaskOutcomes({
        runs: [runOf("status"), runOf("settled"), runOf("line")],
        update: { postId: "post-1", revision: 4, whereStands: "Shipping Friday" },
        card: cardAt(4),
        statusApplied: true,
        overridden: ["status", "settled"],
      }),
    ).toEqual([
      { task: "status", outcome: "overridden" },
      { task: "settled", outcome: "overridden" },
      { task: "line", outcome: "applied" },
    ]);
  });

  it("still reports a person's status and a stale card first", () => {
    expect(
      cardTaskOutcomes({
        runs: [runOf("status"), runOf("settled")],
        update: { postId: "post-1", revision: 4, whereStands: "Shipping Monday" },
        card: cardAt(5),
        statusApplied: false,
        overridden: ["status", "settled"],
      }),
    ).toEqual([
      { task: "status", outcome: "skipped_person" },
      { task: "settled", outcome: "stale" },
    ]);
  });

  it("counts an update the card already matches as applied without a revision bump", () => {
    expect(
      cardTaskOutcomes({
        runs: [runOf("line")],
        update: {
          postId: "post-1",
          revision: 5,
          whereStands: "Shipping Friday",
          openQuestions: [],
        },
        card: cardAt(4),
        statusApplied: true,
        overridden: [],
      }),
    ).toEqual([{ task: "line", outcome: "applied" }]);
  });

  it("keeps an unwritten agreement stale even when the other fields match", () => {
    expect(
      cardTaskOutcomes({
        runs: [runOf("settled")],
        update: {
          postId: "post-1",
          revision: 5,
          whereStands: "Shipping Friday",
          agreedStatement: "We ship Friday.",
        },
        card: cardAt(4),
        statusApplied: true,
        overridden: [],
      }),
    ).toEqual([{ task: "settled", outcome: "stale" }]);
  });
});
