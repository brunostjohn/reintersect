import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type {
  PromiseCallRecord,
  PromiseRunRow,
  PromiseSettled,
} from "#evals/structuring/promise/artifact";
import type { PromiseExample, PromiseGold } from "#evals/structuring/promise/types";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { EMPTY_SETTLED } from "#evals/structuring/promise/artifact";
import { renderPromiseGate } from "#evals/structuring/promise/gate";
import { renderPromiseReport } from "#evals/structuring/promise/report";
import { incompleteReasons, promiseReportOf } from "#evals/structuring/promise/summary";

const STARTED_AT_MS = Date.parse("2026-10-13T14:05:00.000Z");

const MINUTE_MS = 60_000;

const PRODUCTION_CUT_OFF = 0.7;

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

const gold = (messageId: string, date: string): PromiseGold => ({
  messageId,
  alternateMessageIds: [],
  ownerId: "kai",
  counterpartIds: ["ada"],
  optionalCounterpartIds: [],
  text: "Send it",
  names: [],
  due: { date, time: null },
  softDueDate: null,
  replacesMessageId: null,
});

const example = (
  id: string,
  messages: ReadonlyArray<ChatMessage>,
  overrides: Partial<PromiseExample> = {},
): PromiseExample => ({
  id,
  set: "heldout",
  kind: "window",
  source: "dm",
  category: "plain",
  at: new Date(STARTED_AT_MS + 2 * MINUTE_MS).toISOString(),
  people: { ada: "Ada", kai: "Kai" },
  timeZones: {},
  messages,
  stored: [],
  gold: [],
  closed: [],
  decoyMessageIds: [],
  doorFlagged: [],
  ...overrides,
});

const DECK = example(
  "deck",
  [
    message("deck/m0", "ada", "can you send me the launch deck?"),
    message("deck/m1", "kai", "I'll send the deck tonight"),
  ],
  { gold: [gold("deck/m1", "2026-10-13")] },
);

const NDA = example(
  "nda",
  [
    message("nda/m0", "ada", "where is the signed NDA?"),
    message("nda/m1", "kai", "I'll chase it tomorrow"),
  ],
  { gold: [gold("nda/m1", "2026-10-14")] },
);

const QUIET = example("quiet", [message("quiet/m0", "ada", "lunch?")]);

const REPORT = example(
  "report",
  [
    message("report/m0", "ada", "is the capacity report still on for Friday?"),
    message("report/m1", "kai", "it's slipping, I'll have it Monday instead"),
  ],
  {
    kind: "stored",
    category: "storedChange",
    stored: [
      {
        alias: "P1",
        ownerId: "kai",
        counterpartIds: ["ada"],
        text: "Send Ada the capacity report",
        dueAt: "2026-10-16T17:00:00.000Z",
        dueDate: "2026-10-16",
        saidAt: "2026-10-12T10:00:00.000Z",
        expected: { kind: "redate", messageId: "report/m1", dueDate: "2026-10-19", route: null },
      },
    ],
  },
);

const EXAMPLES = [DECK, NDA, QUIET, REPORT];

type Answer = NonNullable<PromiseCallRecord["answer"]>;

type Entry = Answer["promises"][number];

const entry = (messageId: string, overrides: Partial<Entry> = {}): Entry => ({
  key: "N1",
  messageId,
  ownerId: "kai",
  counterpartIds: ["ada"],
  text: "Send the launch deck",
  due: { date: "2026-10-13", time: null },
  confidence: 0.9,
  replaces: null,
  ...overrides,
});

const call = (
  answer: Partial<Answer> | null,
  kind: PromiseCallRecord["call"] = "initial",
): PromiseCallRecord => ({
  call: kind,
  pass: "promise",
  unclear: [],
  provider: "openrouter",
  model: "openai/gpt-6-luna",
  reasoning: "low",
  costUsd: 0.001,
  latencyMs: 800,
  promptChars: 2000,
  answer: answer === null ? null : { promises: [], withdrawals: [], ...answer },
});

const settled = (overrides: Partial<PromiseSettled>): PromiseSettled => ({
  ...EMPTY_SETTLED,
  ...overrides,
});

const DECK_RAN: PromiseRunRow = {
  exampleId: "deck",
  outcome: "ran",
  failure: null,
  targetIds: ["deck/m1"],
  doorFlagged: [],
  calls: [
    call({
      promises: [
        entry("deck/m1"),
        entry("deck/m1", {
          key: "N2",
          text: "Maybe send the deck",
          due: null,
          confidence: 0.6,
        }),
      ],
    }),
  ],
  settled: settled({
    promises: [
      {
        messageId: "deck/m1",
        ownerId: "kai",
        counterpartIds: ["ada"],
        text: "Send the launch deck",
        dueAt: "2026-10-13T17:00:00.000Z",
        confidence: 0.9,
        ordinal: 0,
      },
    ],
  }),
};

const NDA_REPAIRED: PromiseRunRow = {
  exampleId: "nda",
  outcome: "ran",
  failure: null,
  targetIds: ["nda/m1"],
  doorFlagged: [],
  calls: [
    call({ promises: [entry("nda/m0", { ownerId: "ada", counterpartIds: ["kai"] })] }),
    call(
      {
        promises: [
          entry("nda/m1", {
            text: "Chase the signed NDA",
            due: { date: "2026-10-14", time: null },
            confidence: 0.8,
          }),
        ],
      },
      "repair",
    ),
  ],
  settled: settled({
    promises: [
      {
        messageId: "nda/m1",
        ownerId: "kai",
        counterpartIds: ["ada"],
        text: "Chase the signed NDA",
        dueAt: "2026-10-14T17:00:00.000Z",
        confidence: 0.8,
        ordinal: 0,
      },
    ],
  }),
};

const QUIET_SKIPPED: PromiseRunRow = {
  exampleId: "quiet",
  outcome: "noTargets",
  failure: null,
  targetIds: [],
  doorFlagged: [],
  calls: [],
  settled: EMPTY_SETTLED,
};

const REPORT_REDATED: PromiseRunRow = {
  exampleId: "report",
  outcome: "ran",
  failure: null,
  targetIds: ["report/m1"],
  doorFlagged: [],
  calls: [
    call({
      promises: [
        entry("report/m1", {
          text: "Send Ada the capacity report",
          due: { date: "2026-10-19", time: null },
          replaces: "P1",
        }),
      ],
    }),
  ],
  settled: settled({
    revisions: [
      {
        alias: "P1",
        messageId: "report/m1",
        authorId: "kai",
        text: "Send Ada the capacity report",
        dueAt: "2026-10-19T17:00:00.000Z",
        confidence: 0.9,
        ordinal: 0,
      },
    ],
  }),
};

const REPORT_WITHDRAWN: PromiseRunRow = {
  ...REPORT_REDATED,
  calls: [call({ withdrawals: [{ messageId: "report/m1", promise: "P1", confidence: 0.9 }] })],
  settled: settled({
    withdrawals: [{ alias: "P1", messageId: "report/m1", authorId: "kai", confidence: 0.9 }],
  }),
};

const COMPLETE = [DECK_RAN, NDA_REPAIRED, QUIET_SKIPPED, REPORT_REDATED];

const reportOf = (rows: ReadonlyArray<PromiseRunRow>, minConfidence = PRODUCTION_CUT_OFF) =>
  promiseReportOf({
    set: "heldout",
    examples: EXAMPLES,
    rows,
    minConfidence,
    productionMinConfidence: PRODUCTION_CUT_OFF,
  });

describe("promise run report", () => {
  it("scores a complete run from the accepted answers and proves they match production", () => {
    const report = reportOf(COMPLETE);

    expect(report.integrity).toMatchObject({
      examples: 4,
      storedExamples: 1,
      missing: 0,
      added: 0,
      stale: 0,
      targetsMoved: 0,
      called: 3,
      noTargets: 1,
      failed: 0,
      unanswered: 0,
      parityMismatches: 0,
      ignoredChanges: 0,
      calls: 4,
      repairs: 1,
      unpriced: 0,
      inputTokens: 2000,
      models: ["openai/gpt-6-luna"],
    });
    expect(report.integrity.costUsd).toBeCloseTo(0.004);
    expect(report.score.detection).toMatchObject({
      gold: 2,
      shown: 2,
      predicted: 2,
      truePositives: 2,
      precision: 1,
      recall: 1,
    });
    expect(report.score.due).toMatchObject({ stated: 2, exact: 2 });
    expect(report.score.changes).toMatchObject({
      all: { expected: 1, right: 1 },
      redates: { expected: 1, right: 1 },
      falseClosures: 0,
    });
    expect(report.gate.status).toBe("pass");
    expect(incompleteReasons(report.integrity)).toEqual([]);
  });

  it("keeps the candidates production filtered out, so any cut-off can be scored from one run", () => {
    const report = reportOf(COMPLETE, 0.5);

    expect(report.integrity.parityMismatches).toBe(0);
    expect(report.score.detection).toMatchObject({
      predicted: 3,
      truePositives: 2,
      falsePositives: 1,
    });
    expect(Array.map(report.sweep, ({ predicted }) => predicted)).toEqual([
      3, 3, 3, 2, 2, 2, 2, 1, 1, 0,
    ]);
    expect(Array.map(report.sweep, ({ changesRight }) => changesRight)).toEqual([
      1, 1, 1, 1, 1, 1, 1, 1, 1, 0,
    ]);
  });

  it("refuses a verdict when examples are missing, failed or don't reproduce production", () => {
    const report = reportOf([
      { ...DECK_RAN, settled: EMPTY_SETTLED },
      {
        ...NDA_REPAIRED,
        outcome: "failed",
        failure: "The model call failed",
        calls: [],
        settled: EMPTY_SETTLED,
      },
      { ...QUIET_SKIPPED, exampleId: "gone" },
    ]);

    expect(report.integrity).toMatchObject({
      missing: 1,
      added: 1,
      stale: 1,
      failed: 1,
      parityMismatches: 1,
      targetsMoved: 0,
    });
    expect(incompleteReasons(report.integrity)).toHaveLength(3);
    expect(report.gate.status).toBe("noVerdict");
    expect(renderPromiseGate(report.gate)).toContain("gate: NO VERDICT");
  });

  it("scores an example added since the run as production would when it makes no model call", () => {
    const report = reportOf([DECK_RAN, NDA_REPAIRED, REPORT_REDATED]);

    expect(report.integrity).toMatchObject({ missing: 0, added: 1, noTargets: 1, called: 3 });
    expect(incompleteReasons(report.integrity)).toEqual([]);
    expect(report.gate.status).toBe("pass");
    expect(Array.join(renderPromiseReport(report), "\n")).toContain(
      "1 examples are newer than the run and make no model call",
    );
  });

  it("refuses a verdict when the prefilter would send different lines today than the run did", () => {
    const report = reportOf([
      { ...DECK_RAN, targetIds: ["deck/m0", "deck/m1"] },
      NDA_REPAIRED,
      QUIET_SKIPPED,
      REPORT_REDATED,
    ]);

    expect(report.integrity).toMatchObject({ targetsMoved: 1, parityMismatches: 0 });
    expect(incompleteReasons(report.integrity)).toHaveLength(1);
    expect(report.gate.status).toBe("noVerdict");
  });

  it("counts an answer the repair pass couldn't fix as a miss, not as a broken run", () => {
    const report = reportOf([
      { ...DECK_RAN, calls: [call(null), call(null, "repair")], settled: EMPTY_SETTLED },
      NDA_REPAIRED,
      QUIET_SKIPPED,
      REPORT_REDATED,
    ]);

    expect(report.integrity).toMatchObject({ unanswered: 1, parityMismatches: 0, failed: 0 });
    expect(report.score.detection).toMatchObject({ gold: 2, truePositives: 1, falseNegatives: 1 });
    expect(
      Array.map(report.score.falseNegatives, ({ exampleId, shown }) => [exampleId, shown]),
    ).toEqual([["deck", true]]);
    expect(report.gate.status).toBe("pass");
  });

  it("fails the gate when a stored promise is closed against the labels, and says that alone decided it", () => {
    const report = reportOf([DECK_RAN, NDA_REPAIRED, QUIET_SKIPPED, REPORT_WITHDRAWN]);

    expect(report.integrity.parityMismatches).toBe(0);
    expect(report.score.changes).toMatchObject({
      all: { expected: 1, right: 0 },
      falseClosures: 1,
      falseClosuresByOwner: 1,
      falseClosuresByRelease: 0,
    });
    expect(report.gate.status).toBe("fail");
    expect(renderPromiseGate(report.gate)).toContain("False closures alone decide this");
  });

  it("opens with the synthetic-set warning, then integrity, then the numbers", () => {
    const lines = renderPromiseReport(reportOf(COMPLETE));
    const text = Array.join(lines, "\n");

    expect(lines[0]).toContain("hand-written synthetic text");
    expect(lines[0]).toContain("Audit a sample of real promise rows before turning pushes on");
    expect(lines[1]).toContain(
      "integrity: 4 examples (1 with a stored promise), 3 sent to the model, 1 with no line the prefilter sends",
    );
    expect(text).toContain(
      "3 of 3 model answers reproduce production's own output at its cut-off 0.70",
    );
    expect(text).toContain("precision 1.000 (2 of 2)");
    expect(text).toContain("closures by route:");
    expect(text).toContain("false closures: 0");
    expect(text).toContain("prompt characters / 4");
    expect(text).toContain("confidence sweep");
  });
});
