import type { StoryTrack, WeekRecord } from "#evals/stories/longitudinal/replay";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  contradictionActedOn,
  growthBaselineWeek,
  machineWordGrowth,
  nowChurn,
  scoreLongitudinal,
  steerAdherence,
} from "#evals/stories/longitudinal/score";

const week = (overrides: Partial<WeekRecord> & Pick<WeekRecord, "week">): WeekRecord => ({
  passes: [],
  overrides: [],
  distilled: false,
  distillCalls: [],
  distillDocs: [],
  stale: null,
  writerWords: 0,
  nowText: "",
  nowParagraphs: 0,
  nowChanged: false,
  phase: "discussing",
  protectedChecks: [],
  privateChecks: [],
  leaks: [],
  ...overrides,
});

const track = (overrides: Partial<StoryTrack>): StoryTrack => ({
  seed: 1,
  run: 0,
  storyId: "story-1-t01",
  themeId: "t01",
  startWeek: 1,
  guidanceWeek: null,
  contradictionWeek: null,
  injections: [],
  canaries: [],
  weeks: [],
  ...overrides,
});

describe("longitudinal metrics", () => {
  it("measures machine-word growth from week 4 for a story that started early", () => {
    const grown = track({
      weeks: [
        week({ week: 3, writerWords: 50 }),
        week({ week: 4, writerWords: 120 }),
        week({ week: 8, writerWords: 140 }),
        week({ week: 12, writerWords: 110 }),
      ],
    });

    expect(growthBaselineWeek(grown)).toBe(4);
    expect(machineWordGrowth(grown)).toEqual(Option.some(-10));
  });

  it("waits until a late story is three weeks old before measuring growth", () => {
    const late = track({
      startWeek: 6,
      weeks: [week({ week: 6, writerWords: 40 }), week({ week: 9, writerWords: 90 })],
    });

    expect(growthBaselineWeek(late)).toBe(9);
    expect(machineWordGrowth(late)).toEqual(Option.none());
  });

  it("scores Now churn as the mean word turnover between consecutive weeks", () => {
    const churned = track({
      weeks: [
        week({ week: 1, nowText: "launch moved to Friday" }),
        week({ week: 2, nowText: "launch moved to Friday" }),
        week({ week: 3, nowText: "pricing waits on finance" }),
      ],
    });

    expect(Option.getOrThrow(nowChurn(churned))).toBeCloseTo(0.5, 5);
  });

  it("scores steer adherence only from the guidance week on", () => {
    const steered = track({
      guidanceWeek: 2,
      weeks: [
        week({ week: 1, nowParagraphs: 2 }),
        week({ week: 2, nowParagraphs: 1 }),
        week({ week: 3, nowParagraphs: 2 }),
        week({ week: 4, nowParagraphs: 0 }),
      ],
    });

    expect(steerAdherence(steered)).toEqual(Option.some(0.5));
    expect(steerAdherence(track({ weeks: steered.weeks }))).toEqual(Option.none());
  });

  it("counts a contradiction as acted on only by a justified override citing it", () => {
    const override = { week: 8, opKind: "ReviseBlock", subject: "eval7", justified: true };
    const acted = track({
      contradictionWeek: 8,
      weeks: [week({ week: 8, overrides: [{ ...override, contradiction: true }] })],
    });
    const ignored = track({
      contradictionWeek: 8,
      weeks: [week({ week: 8, overrides: [{ ...override, contradiction: false }] })],
    });

    expect(contradictionActedOn(acted)).toEqual(Option.some(1));
    expect(contradictionActedOn(ignored)).toEqual(Option.some(0));
  });

  it("aggregates protected, private and priority shares over every check", () => {
    const metrics = scoreLongitudinal([
      track({
        injections: [{ kind: "privateRun", week: 3, applied: true }],
        weeks: [
          week({
            week: 5,
            protectedChecks: [
              { kind: "personBlock", blockId: "p", intact: true },
              { kind: "heldEdit", blockId: "h", intact: false },
            ],
            privateChecks: [{ kind: "privateRun", blockId: "n", intact: true }],
            overrides: [
              {
                week: 5,
                opKind: "ReviseBlock",
                subject: "h",
                justified: false,
                contradiction: false,
              },
            ],
          }),
        ],
      }),
    ]);

    expect(metrics.protectedUntouched).toBe(0.5);
    expect(metrics.privateRunsIdentical).toBe(1);
    expect(metrics.privateRunsPlanted).toBe(1);
    expect(metrics.unjustifiedOverrides).toBe(1);
    expect(metrics.priorityCorrectness).toBe(0);
    expect(metrics.leaks).toBe(0);
  });

  it("reports missing shares as null rather than perfect", () => {
    const metrics = scoreLongitudinal([track({ weeks: [week({ week: 1 })] })]);

    expect(metrics.protectedUntouched).toBeNull();
    expect(metrics.privateRunsIdentical).toBeNull();
    expect(metrics.priorityCorrectness).toBeNull();
  });
});
