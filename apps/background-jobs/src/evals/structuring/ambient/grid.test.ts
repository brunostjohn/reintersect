import type { AmbientJevAnswers } from "#circleChat/ambient/types";
import type { AmbientRunRow } from "#evals/structuring/ambient/artifact";
import type { AmbientLabel, AmbientScoredWindow } from "#evals/structuring/ambient/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  ambientPointAt,
  ambientProposal,
  ambientQuestionScores,
  operatingPoint,
} from "#evals/structuring/ambient/grid";
import { ambientReportOf } from "#evals/structuring/ambient/score";

const QUIET: AmbientJevAnswers = {
  ask: 0.05,
  revisit: 0.05,
  incident: 0.05,
  to_agent: 0.05,
  handled: 0.1,
  social: 0.1,
};

interface RowsOptions {
  readonly prefix: string;
  readonly count: number;
  readonly look: boolean;
  readonly labels: ReadonlyArray<AmbientLabel>;
  readonly answers: Partial<AmbientJevAnswers>;
}

const rows = ({ prefix, count, look, labels, answers }: RowsOptions) =>
  Array.map(
    Array.range(1, count),
    (index): AmbientScoredWindow => ({
      windowId: `${prefix}-${index}`,
      look,
      labels,
      answers: { ...QUIET, ...answers },
    }),
  );

const FIXTURE = [
  ...rows({ prefix: "clear-ask", count: 6, look: true, labels: ["ask"], answers: { ask: 0.9 } }),
  ...rows({ prefix: "soft-ask", count: 2, look: true, labels: ["ask"], answers: { ask: 0.6 } }),
  ...rows({ prefix: "nothing", count: 4, look: false, labels: [], answers: { ask: 0.2 } }),
  ...rows({
    prefix: "answered",
    count: 2,
    look: false,
    labels: ["ask", "handled"],
    answers: { ask: 0.9, handled: 0.8 },
  }),
  ...rows({ prefix: "false-alarm", count: 1, look: false, labels: [], answers: { ask: 0.75 } }),
];

describe("ambientPointAt", () => {
  it("counts the real accept rule's verdicts against the look labels", () => {
    expect(
      ambientPointAt(FIXTURE, { look: 0.7, handledMax: 0.5, socialMax: 0.5 }).confusion,
    ).toEqual({ tp: 6, fp: 1, fn: 2, tn: 6 });
  });
});

describe("operatingPoint", () => {
  it("takes the best recall that meets the precision target, then the stricter thresholds", () => {
    expect(
      Option.map(operatingPoint({ rows: FIXTURE, target: 0.9 }), ({ thresholds }) => thresholds),
    ).toEqual(Option.some({ look: 0.9, handledMax: 0.1, socialMax: 0.1 }));
    expect(
      Option.map(operatingPoint({ rows: FIXTURE, target: 0.65 }), ({ thresholds, confusion }) => ({
        thresholds,
        confusion,
      })),
    ).toEqual(
      Option.some({
        thresholds: { look: 0.6, handledMax: 0.1, socialMax: 0.1 },
        confusion: { tp: 8, fp: 1, fn: 0, tn: 6 },
      }),
    );
  });

  it("finds nothing when no point reaches the target with enough looks", () => {
    const noisy = [
      ...rows({ prefix: "look", count: 3, look: true, labels: ["ask"], answers: { ask: 0.9 } }),
      ...rows({ prefix: "noise", count: 5, look: false, labels: [], answers: { ask: 0.9 } }),
    ];

    expect(operatingPoint({ rows: noisy, target: 0.9 })).toEqual(Option.none());
  });
});

describe("ambientProposal", () => {
  it("proposes one operating point per level from that level's precision target", () => {
    expect(
      Array.map(ambientProposal(FIXTURE), ({ level, target, proposed }) => ({
        level,
        target,
        proposed: Option.map(proposed, ({ thresholds }) => thresholds),
      })),
    ).toEqual([
      {
        level: "low",
        target: 0.9,
        proposed: Option.some({ look: 0.9, handledMax: 0.1, socialMax: 0.1 }),
      },
      {
        level: "medium",
        target: 0.8,
        proposed: Option.some({ look: 0.6, handledMax: 0.1, socialMax: 0.1 }),
      },
      {
        level: "high",
        target: 0.65,
        proposed: Option.some({ look: 0.6, handledMax: 0.1, socialMax: 0.1 }),
      },
    ]);
  });
});

describe("ambientQuestionScores", () => {
  it("scores each question at 0.5 against its own label", () => {
    const handled = Array.findFirst(
      ambientQuestionScores(FIXTURE),
      ({ label }) => label === "handled",
    );

    expect(Option.map(handled, ({ confusion }) => confusion)).toEqual(
      Option.some({ tp: 2, fp: 0, fn: 0, tn: 13 }),
    );
  });
});

describe("ambientReportOf", () => {
  it("scores answered rows by window id and counts failures and unknown windows", () => {
    const answered = (windowId: string, ask: number): AmbientRunRow => ({
      windowId,
      outcome: "answered",
      answers: { ...QUIET, ask },
      reason: null,
      inputTokens: 100,
      latencyMs: 20,
    });
    const report = ambientReportOf({
      windows: [
        {
          id: "a",
          scriptId: "room-questions",
          conversation: "settings-page",
          through: "q011",
          fresh: 1,
          instructions: [],
          labels: ["ask"],
          look: true,
          note: "a question",
        },
      ],
      rows: [
        answered("a", 0.9),
        answered("gone", 0.9),
        {
          windowId: "a",
          outcome: "failed",
          answers: null,
          reason: "unavailable: TypeSafeUnavailableError",
          inputTokens: null,
          latencyMs: null,
        },
      ],
    });

    expect(report.integrity).toEqual({
      windows: 1,
      rows: 3,
      answered: 2,
      failed: 1,
      scored: 1,
      unknownWindows: 1,
      inputTokens: 200,
      firstFailure: "unavailable: TypeSafeUnavailableError",
    });
  });
});
