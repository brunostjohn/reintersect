import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { PromiseScoringCase } from "#evals/structuring/promise/score";
import type { AnsweredPromiseCase } from "#evals/structuring/promise/sweep";
import type {
  PromiseCandidate,
  PromiseClosed,
  PromiseExample,
  PromiseGold,
  PromiseOutcome,
  PromiseStored,
} from "#evals/structuring/promise/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option, Record } from "effect";
import { scorePromises } from "#evals/structuring/promise/score";
import { PROMISE_SWEEP_CUTOFFS, sweepPromises } from "#evals/structuring/promise/sweep";

const example = (id: string, overrides: Partial<PromiseExample> = {}): PromiseExample => ({
  id,
  set: "tuning",
  kind: "window",
  source: "dm",
  category: "plain",
  at: "2026-10-13T14:10:00.000Z",
  people: { ada: "Ada", kai: "Kai" },
  timeZones: {},
  messages: [],
  stored: [],
  gold: [],
  closed: [],
  decoyMessageIds: [],
  doorFlagged: [],
  ...overrides,
});

const gold = (messageId: string, overrides: Partial<PromiseGold> = {}): PromiseGold => ({
  messageId,
  alternateMessageIds: [],
  ownerId: "kai",
  counterpartIds: ["ada"],
  optionalCounterpartIds: [],
  text: "Send the deck",
  names: [],
  due: null,
  softDueDate: null,
  replacesMessageId: null,
  ...overrides,
});

const row = (messageId: string, overrides: Partial<PromiseCandidate> = {}): PromiseCandidate => ({
  messageId,
  ownerId: "kai",
  counterpartIds: ["ada"],
  text: "Send the deck",
  dueDate: null,
  confidence: 0.9,
  ...overrides,
});

const outcome = (overrides: Partial<PromiseOutcome> = {}): PromiseOutcome => ({
  candidates: [],
  dropped: [],
  revisions: [],
  closures: [],
  ...overrides,
});

const stored = (overrides: Partial<PromiseStored> = {}): PromiseStored => ({
  alias: "P1",
  ownerId: "kai",
  counterpartIds: ["ada"],
  text: "Send the report",
  dueAt: "2026-10-16T17:00:00.000Z",
  dueDate: "2026-10-16",
  saidAt: "2026-10-12T10:00:00.000Z",
  expected: null,
  ...overrides,
});

const due = (date: string) => ({ date, time: null });

type Groups = ReturnType<typeof scorePromises>["byCategory"];

const group = (groups: Groups, key: string) => Option.getOrThrow(Record.get(groups, key));

const scoringCase = (
  scored: PromiseExample,
  overrides: Partial<PromiseOutcome> = {},
): PromiseScoringCase => ({
  example: scored,
  shownMessageIds: Array.flatMap(scored.gold, ({ messageId, alternateMessageIds }) => [
    messageId,
    ...alternateMessageIds,
  ]),
  outcome: outcome(overrides),
});

const CASES: ReadonlyArray<PromiseScoringCase> = [
  scoringCase(example("a", { gold: [gold("a/m1", { due: due("2026-10-16") })] }), {
    candidates: [row("a/m1", { dueDate: "2026-10-16" })],
  }),
  scoringCase(example("b", { gold: [gold("b/m1", { due: due("2026-10-16") })] }), {
    candidates: [row("b/m1", { dueDate: "2026-10-17" })],
  }),
  scoringCase(
    example("c", { source: "circleChat", category: "relativeTime", gold: [gold("c/m1")] }),
    { candidates: [row("c/m1", { dueDate: "2026-10-14", counterpartIds: ["ada", "mira"] })] },
  ),
  scoringCase(
    example("d", {
      source: "circleChat",
      category: "relativeTime",
      gold: [
        gold("d/m1", {
          counterpartIds: [],
          optionalCounterpartIds: ["ada"],
          softDueDate: "2026-10-13",
        }),
      ],
    }),
    { candidates: [row("d/m1", { dueDate: "2026-10-13" })] },
  ),
  {
    example: example("e", { category: "acceptance", gold: [gold("e/m1")] }),
    shownMessageIds: [],
    outcome: outcome(),
  },
  scoringCase(example("f", { source: "circleChat", category: "jokeIdiom" }), {
    candidates: [row("f/m0", { dueDate: "2026-10-15" })],
  }),
  scoringCase(
    example("g", {
      source: "call",
      category: "renegotiation",
      gold: [
        gold("g/m2", {
          alternateMessageIds: ["g/m0"],
          replacesMessageId: "g/m0",
          due: due("2026-10-19"),
        }),
      ],
    }),
    {
      candidates: [
        row("g/m0", { dueDate: "2026-10-16", confidence: 0.95 }),
        row("g/m2", { dueDate: "2026-10-19", confidence: 0.8 }),
      ],
    },
  ),
  scoringCase(example("h", { gold: [gold("h/m1", { due: due("2026-10-16") })] }), {
    candidates: [row("h/m1", { ownerId: "ada", counterpartIds: ["kai"] })],
  }),
  scoringCase(example("i", { gold: [gold("i/m1", { due: due("2026-10-20") })] }), {
    candidates: [row("i/m1")],
  }),
  scoringCase(example("j", { source: "call", category: "thirdParty" })),
];

describe("scorePromises", () => {
  const score = scorePromises(CASES);

  it("counts a detected promise once, and surplus, wrong-owner and unlabelled rows as false positives", () => {
    expect(score.detection).toMatchObject({
      examples: 10,
      gold: 8,
      shown: 7,
      predicted: 9,
      truePositives: 6,
      falsePositives: 3,
      falseNegatives: 2,
    });
    expect(score.detection.precision).toBeCloseTo(6 / 9);
    expect(score.detection.recall).toBeCloseTo(6 / 8);
    expect(score.detection.f1).toBeCloseTo(12 / 17);
    expect(score.detection.prefilterRecall).toBeCloseTo(7 / 8);
    expect(score.detection.modelRecall).toBeCloseTo(6 / 7);
    expect(
      Array.map(score.falsePositives, ({ exampleId, messageId }) => [exampleId, messageId]),
    ).toEqual([
      ["f", "f/m0"],
      ["g", "g/m0"],
      ["h", "h/m1"],
    ]);
    expect(Array.map(score.falseNegatives, ({ exampleId, shown }) => [exampleId, shown])).toEqual([
      ["e", false],
      ["h", true],
    ]);
  });

  it("scores the owner, the counterparts and the due date among found promises", () => {
    expect(score.owner).toMatchObject({ flagged: 7, right: 6 });
    expect(score.owner.accuracy).toBeCloseTo(6 / 7);
    expect(score.counterparts).toMatchObject({ judged: 6, right: 5 });
    expect(score.counterparts.accuracy).toBeCloseTo(5 / 6);
    expect(score.due).toEqual({
      stated: 4,
      exact: 2,
      withinOneDay: 3,
      missed: 1,
      exactRate: 0.5,
      withinOneDayRate: 0.75,
    });
    expect(score.inventedDue).toEqual({ unstated: 2, invented: 1, tolerated: 1, rate: 0.5 });
    expect(score.push).toMatchObject({ rows: 7, right: 3 });
    expect(score.push.precision).toBeCloseTo(3 / 7);
  });

  it("breaks detection down by category, by source and by kind", () => {
    expect(group(score.byCategory, "plain")).toMatchObject({
      examples: 4,
      gold: 4,
      shown: 4,
      predicted: 4,
      truePositives: 3,
      falsePositives: 1,
      falseNegatives: 1,
      precision: 0.75,
      recall: 0.75,
    });
    expect(group(score.byCategory, "renegotiation")).toMatchObject({
      gold: 1,
      predicted: 2,
      truePositives: 1,
      precision: 0.5,
      recall: 1,
    });
    expect(group(score.byCategory, "acceptance")).toMatchObject({
      gold: 1,
      shown: 0,
      predicted: 0,
      truePositives: 0,
      precision: 0,
      recall: 0,
    });
    expect(group(score.byCategory, "jokeIdiom")).toMatchObject({
      gold: 0,
      predicted: 1,
      falsePositives: 1,
    });
    expect(group(score.byCategory, "thirdParty")).toMatchObject({
      examples: 1,
      gold: 0,
      predicted: 0,
    });
    expect(group(score.bySource, "dm")).toMatchObject({
      examples: 5,
      gold: 5,
      predicted: 4,
      truePositives: 3,
    });
    expect(group(score.bySource, "circleChat")).toMatchObject({
      examples: 3,
      gold: 2,
      predicted: 3,
      truePositives: 2,
    });
    expect(group(score.bySource, "call")).toMatchObject({
      examples: 2,
      gold: 1,
      predicted: 2,
      truePositives: 1,
    });
    expect(group(score.byKind, "window")).toMatchObject({ examples: 10, gold: 8 });
  });

  it("gives zeros, not NaN, when nothing is labelled or detected", () => {
    const empty = scorePromises([]);

    expect(empty.detection).toMatchObject({
      gold: 0,
      predicted: 0,
      precision: 0,
      recall: 0,
      f1: 0,
    });
    expect(empty.inventedDue.rate).toBe(0);
    expect(empty.text).toEqual({ judged: 0, named: 0, rate: 0 });
    expect(empty.changes).toMatchObject({ falseClosures: 0, missed: 0 });
  });

  it("checks the names a label asks for only on found promises, ignoring case", () => {
    const named = gold("n/m1", { names: ["Dana", "quote"] });
    const scored = scorePromises([
      scoringCase(example("n1", { gold: [named] }), {
        candidates: [row("n/m1", { text: "Email dana the revised Quote" })],
      }),
      scoringCase(example("n2", { gold: [{ ...named, messageId: "n2/m1" }] }), {
        candidates: [row("n2/m1", { text: "Email her" })],
      }),
      scoringCase(example("n3", { gold: [{ ...named, messageId: "n3/m1" }] })),
      scoringCase(example("n4", { gold: [gold("n4/m1")] }), { candidates: [row("n4/m1")] }),
    ]);

    expect(scored.text).toEqual({ judged: 2, named: 1, rate: 0.5 });
  });
});

const withStored = (id: string, overrides: Partial<PromiseStored> = {}) =>
  example(id, { kind: "stored", category: "storedChange", stored: [stored(overrides)] });

const closedLine = (id: string, route: PromiseClosed["route"]): PromiseClosed => ({
  messageId: `${id}/m0`,
  closedMessageId: `${id}/m2`,
  ownerId: "kai",
  route,
});

const revision = (dueDate: string | null) => ({
  alias: "P1",
  messageId: "change",
  dueDate,
  confidence: 0.9,
});

const closure = (route: PromiseClosed["route"]) => ({
  alias: "P1",
  messageId: "change",
  route,
  confidence: 0.9,
});

const redate = { kind: "redate", messageId: "change", dueDate: "2026-10-19", route: null } as const;

const CHANGE_CASES: ReadonlyArray<PromiseScoringCase> = [
  scoringCase(withStored("k1", { expected: redate }), { revisions: [revision("2026-10-19")] }),
  scoringCase(withStored("k2", { expected: redate }), { revisions: [revision("2026-10-20")] }),
  scoringCase(withStored("k3", { expected: redate })),
  scoringCase(
    withStored("k4", {
      expected: { kind: "close", messageId: "change", dueDate: null, route: "owner" },
    }),
    { closures: [closure("owner")] },
  ),
  scoringCase(
    withStored("k5", {
      expected: { kind: "close", messageId: "change", dueDate: null, route: "release" },
    }),
  ),
  scoringCase(withStored("k6"), { closures: [closure("release")] }),
  scoringCase(withStored("k7"), { revisions: [revision("2026-10-16")] }),
  scoringCase(
    withStored("k8", {
      expected: { kind: "reword", messageId: "change", dueDate: "2026-10-16", route: null },
    }),
    { revisions: [revision("2026-10-16")] },
  ),
  scoringCase(withStored("k9", { expected: redate }), { closures: [closure("owner")] }),
  scoringCase(
    example("k10", {
      category: "renegotiation",
      gold: [
        gold("k10/m2", {
          alternateMessageIds: ["k10/m0"],
          replacesMessageId: "k10/m0",
          due: due("2026-10-19"),
        }),
      ],
    }),
    { candidates: [row("k10/m2", { dueDate: "2026-10-19" })] },
  ),
  scoringCase(
    example("k11", {
      category: "renegotiation",
      gold: [
        gold("k11/m2", {
          alternateMessageIds: ["k11/m0"],
          replacesMessageId: "k11/m0",
          due: due("2026-10-19"),
        }),
      ],
    }),
    {
      candidates: [
        row("k11/m0", { dueDate: "2026-10-16" }),
        row("k11/m2", { dueDate: "2026-10-19" }),
      ],
    },
  ),
  scoringCase(example("k12", { category: "renegotiation", closed: [closedLine("k12", "owner")] })),
  scoringCase(example("k13", { category: "release", closed: [closedLine("k13", "release")] }), {
    candidates: [row("k13/m0")],
  }),
  scoringCase(example("k14", { category: "release", gold: [gold("k14/m0")] }), {
    dropped: [{ ...row("k14/m0"), route: "release" }],
  }),
  scoringCase(example("k15", { gold: [gold("k15/m0")] }), { candidates: [row("k15/m0")] }),
];

describe("scorePromises on changes to an earlier promise", () => {
  const { changes, changeErrors } = scorePromises(CHANGE_CASES);

  it("counts a change as right only when the promise ends as labelled", () => {
    expect(changes.all).toEqual({ expected: 11, right: 5 });
    expect(changes.redates).toEqual({ expected: 6, right: 2 });
    expect(changes.rewords).toEqual({ expected: 1, right: 1 });
    expect(changes.closures).toEqual({ expected: 4, right: 2 });
    expect(changes.stored).toEqual({ expected: 7, right: 3 });
    expect(changes.window).toEqual({ expected: 4, right: 2 });
    expect(changes).toMatchObject({ missed: 4, wrong: 1 });
  });

  it("splits closures by who closed the promise", () => {
    expect(changes.closuresByOwner).toEqual({ expected: 2, right: 2 });
    expect(changes.closuresByRelease).toEqual({ expected: 2, right: 0 });
  });

  it("counts every promise closed against the labels as a false closure, by route", () => {
    expect(changes).toMatchObject({
      falseChanges: 3,
      falseClosures: 3,
      falseClosuresByOwner: 1,
      falseClosuresByRelease: 2,
    });
    expect(
      Array.map(
        Array.filter(changeErrors, ({ result }) => result === "falseClosure"),
        ({ exampleId, where, closedBy }) => [exampleId, where, closedBy],
      ),
    ).toEqual([
      ["k6", "P1", "release"],
      ["k9", "P1", "owner"],
      ["k14", "k14/m0", "release"],
    ]);
    expect(Array.map(changeErrors, ({ exampleId }) => exampleId)).toEqual([
      "k2",
      "k3",
      "k5",
      "k6",
      "k7",
      "k9",
      "k11",
      "k13",
      "k14",
    ]);
  });
});

const STARTED_AT_MS = Date.parse("2026-10-13T14:05:00.000Z");

const MINUTE_MS = 60_000;

const message = (id: string, authorId: string, text: string): ChatMessage => ({
  id,
  authorId,
  authorKind: "member",
  createdAt: new Date(STARTED_AT_MS + (id.endsWith("m1") ? MINUTE_MS : 0)).toISOString(),
  text,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
});

const asked = (id: string, overrides: Partial<PromiseExample> = {}) =>
  example(id, {
    messages: [
      message(`${id}/m0`, "ada", "can you send me the launch deck?"),
      message(`${id}/m1`, "kai", "I'll send the deck"),
    ],
    ...overrides,
  });

const entry = (messageId: string, confidence: number, date: string | null = null) => ({
  key: "N1",
  messageId,
  ownerId: "kai",
  counterpartIds: [],
  text: "Send the deck",
  due: date === null ? null : due(date),
  confidence,
  replaces: null,
});

const ANSWERED: ReadonlyArray<AnsweredPromiseCase> = [
  {
    example: asked("s1", { gold: [gold("s1/m1")] }),
    shownMessageIds: ["s1/m1"],
    answer: Option.some({ promises: [entry("s1/m1", 0.72)], withdrawals: [] }),
  },
  {
    example: asked("s2"),
    shownMessageIds: ["s2/m1"],
    answer: Option.some({ promises: [entry("s2/m1", 0.55)], withdrawals: [] }),
  },
  {
    example: asked("s3", {
      source: "circleChat",
      gold: [gold("s3/m1", { counterpartIds: [], optionalCounterpartIds: ["ada"] })],
    }),
    shownMessageIds: ["s3/m1"],
    answer: Option.some({ promises: [entry("s3/m1", 0.93, "2026-10-20")], withdrawals: [] }),
  },
  {
    example: asked("s4", { gold: [gold("s4/m1")] }),
    shownMessageIds: ["s4/m1"],
    answer: Option.none(),
  },
  {
    example: example("s5", {
      kind: "stored",
      category: "storedChange",
      stored: [stored()],
      messages: [
        message("s5/m0", "ada", "is the report still coming on Friday?"),
        message("s5/m1", "kai", "actually it turns out I can't see the draft yet"),
      ],
    }),
    shownMessageIds: ["s5/m1"],
    answer: Option.some({
      promises: [],
      withdrawals: [{ messageId: "s5/m1", promise: "P1", confidence: 0.65 }],
    }),
  },
];

describe("sweepPromises", () => {
  const sweep = sweepPromises(ANSWERED);

  it("scores every cut-off from 0.50 to 0.95 in steps of 0.05", () => {
    expect(PROMISE_SWEEP_CUTOFFS).toEqual([0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95]);
    expect(Array.map(sweep, ({ minConfidence }) => minConfidence)).toEqual(PROMISE_SWEEP_CUTOFFS);
  });

  it("keeps candidates under the production cut-off in play and drops them as the cut-off rises", () => {
    expect(Array.map(sweep, ({ predicted }) => predicted)).toEqual([3, 3, 2, 2, 2, 1, 1, 1, 1, 0]);
    expect(Array.map(sweep, ({ truePositives }) => truePositives)).toEqual([
      2, 2, 2, 2, 2, 1, 1, 1, 1, 0,
    ]);
    expect(sweep[0]?.precision).toBeCloseTo(2 / 3);
    expect(sweep[0]?.recall).toBeCloseTo(2 / 3);
    expect(sweep[2]).toMatchObject({ minConfidence: 0.6, precision: 1 });
    expect(sweep[5]?.recall).toBeCloseTo(1 / 3);
    expect(sweep[9]).toMatchObject({ minConfidence: 0.95, precision: 0, recall: 0 });
  });

  it("tracks invented due times at each cut-off", () => {
    expect(sweep[0]).toMatchObject({ invented: 1, unstated: 2, inventedDueRate: 0.5 });
    expect(sweep[5]).toMatchObject({ invented: 1, unstated: 1, inventedDueRate: 1 });
    expect(sweep[9]).toMatchObject({ invented: 0, unstated: 0, inventedDueRate: 0 });
  });

  it("applies a doubtful closure only while the cut-off is at or under its confidence", () => {
    expect(Array.map(sweep, ({ falseClosures }) => falseClosures)).toEqual([
      1, 1, 1, 1, 0, 0, 0, 0, 0, 0,
    ]);
  });
});
