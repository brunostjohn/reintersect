import type { AgreedJevCheck } from "#circleChat/agreed/types";
import type { CardTaskAttempt } from "#circleChat/cards/task";
import type { LoggedCardRun } from "#circleChat/cards/tasks";
import type { CardTaskKind } from "#circleChat/cards/types";
import { describe, expect, it } from "@effect/vitest";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { Option } from "effect";
import { cardTaskOutcomes, cardTaskRows, overriddenTasks } from "#circleChat/cards/logRows";
import { DEFAULT_TASK_ROUTES } from "#circleChat/route/config";

const SETTLED = {
  agreed: true,
  statement: "Ship on Friday",
  evidenceMessageIds: ["m1", "m2"],
  confidence: 0.92,
};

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
  first: Option.some({ agreed: true }),
  firstProblems: ["The evidence only shows the person who proposed it"],
  last: Option.some(output),
  repaired: true,
  problems: [],
  costUsd: Option.some(0.002),
  latencyMs: 120,
  fallbackReason: Option.none(),
});

const jev = (outcome: AgreedJevCheck["outcome"]): AgreedJevCheck => ({
  outcome,
  questionsVersion: "test",
  model: "jev",
  proposalId: "m1",
  answers: null,
  thresholds: { agreedMin: 0.5, proposalMin: 0.5, pushbackMax: 0.5 },
  reason: null,
  inputTokens: null,
  latencyMs: null,
});

const settledRun = (secondKey: Option.Option<AgreedJevCheck>): LoggedCardRun<unknown> => ({
  task: "settled",
  promptVersion: "test",
  input: { ask: { trigger: "candidate", atMs: 1, heardThroughMs: 1 } },
  run: { primary: Option.some(attempt(SETTLED)), shadow: Option.none() },
  secondKey,
});

const CONTEXT = { teamId: "team", postId: "post", requestKey: "refresh", revision: 4 };

describe("cardTaskRows", () => {
  it("logs the rules version, the first answer, its problems and the repair", () => {
    const [row] = cardTaskRows(CONTEXT, settledRun(Option.none()));

    expect(row).toMatchObject({
      rulesVersion: RULES_VERSION,
      firstOutput: JSON.stringify({ agreed: true }),
      firstProblems: ["The evidence only shows the person who proposed it"],
      problems: [],
      repaired: true,
      outcome: "logged",
    });
  });

  it("marks an Agreed that Jev rejected as overridden, never applied", () => {
    const [row] = cardTaskRows(CONTEXT, settledRun(Option.some(jev("rejected"))));

    expect(row).toMatchObject({ outcome: "overridden", fallbackReason: "jev_rejected" });
  });

  it("keeps an unavailable Jev as unavailable", () => {
    const [row] = cardTaskRows(CONTEXT, settledRun(Option.some(jev("unavailable"))));

    expect(row).toMatchObject({ outcome: "unavailable", fallbackReason: "jev_unavailable" });
  });
});

const runOf = (task: CardTaskKind): LoggedCardRun<unknown> => ({
  ...settledRun(Option.none()),
  task,
});

describe("overriddenTasks", () => {
  it("flags a status answer the card did not end on", () => {
    expect(
      overriddenTasks({
        status: Option.some(STATUS),
        settled: Option.none(),
        statusSet: DEFAULT_STATUS_SET,
        finalPhase: "agreed",
        agreementHeld: false,
      }),
    ).toEqual(["status"]);
  });

  it("keeps a status answer the card ended on", () => {
    expect(
      overriddenTasks({
        status: Option.some(STATUS),
        settled: Option.none(),
        statusSet: DEFAULT_STATUS_SET,
        finalPhase: "discussing",
        agreementHeld: false,
      }),
    ).toEqual([]);
  });

  it("flags an Agreed answer the card never recorded", () => {
    expect(
      overriddenTasks({
        status: Option.none(),
        settled: Option.some(SETTLED),
        statusSet: DEFAULT_STATUS_SET,
        finalPhase: "discussing",
        agreementHeld: false,
      }),
    ).toEqual(["settled"]);
  });

  it("keeps an Agreed answer the card holds and any not-agreed answer", () => {
    expect(
      overriddenTasks({
        status: Option.none(),
        settled: Option.some(SETTLED),
        statusSet: DEFAULT_STATUS_SET,
        finalPhase: "agreed",
        agreementHeld: true,
      }),
    ).toEqual([]);
    expect(
      overriddenTasks({
        status: Option.none(),
        settled: Option.some({ ...SETTLED, agreed: false }),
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
    openQuestions: [],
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
