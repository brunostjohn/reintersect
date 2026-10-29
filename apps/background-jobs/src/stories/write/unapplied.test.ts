import type { StoryTaskLogRow } from "#stories/task/types";
import type { StoryOpDropped } from "#stories/write/applyTypes";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { recordStoryTaskCall } from "#stories/task/log";
import { makeStoryTaskLogMemory } from "#stories/task/testFixtures";
import { NOTHING_APPLIED } from "#stories/write/apply";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import {
  addHistory,
  passContext,
  passResult,
  retitle,
  rewriteNow,
} from "#stories/write/testFixtures";
import { passNeedsRetry, reportUnappliedPass, unappliedOps } from "#stories/write/unapplied";

const OPS = [retitle(), rewriteNow(), addHistory()];

const DROPPED: ReadonlyArray<StoryOpDropped> = [
  { index: 1, op: rewriteNow(), reason: "unsupported" },
  { index: 2, op: addHistory(), reason: "unsupported" },
  { index: 0, op: retitle(), reason: "conflict" },
];

const HELD_BACK: ReadonlyArray<StoryOpDropped> = [
  { index: 0, op: retitle(), reason: "owned" },
  { index: 1, op: rewriteNow(), reason: "uncovered" },
  { index: 2, op: addHistory(), reason: "duplicate" },
];

const unlanded = (dropped: ReadonlyArray<StoryOpDropped>) => ({
  result: passResult(passContext(), OPS),
  applied: { ...NOTHING_APPLIED, dropped },
});

const WRITER_ROW: StoryTaskLogRow = {
  organizationId: "org-1",
  storyId: "story_1",
  task: "write",
  model: "openai/gpt-6.1-sol",
  promptVersion: "test-prompt",
  input: Option.none(),
  output: Option.none(),
  outcome: "accepted",
  problems: [],
  costUsd: 0.25,
  latencyMs: 1200,
};

describe("unappliedOps", () => {
  it("names the accepted ops of a pass that committed no revision", () => {
    const landing = unlanded(DROPPED);

    expect(Option.map(unappliedOps(landing), (ops) => ops.length)).toStrictEqual(Option.some(3));
    expect(passNeedsRetry(landing)).toBe(true);
  });

  it("retries a conflict, a rejection or an unsupported op, but not a pass policy held back", () => {
    expect(passNeedsRetry(unlanded(HELD_BACK))).toBe(false);
    expect(
      passNeedsRetry(
        unlanded([
          { index: 0, op: retitle(), reason: "phaseHeld" },
          { index: 1, op: rewriteNow(), reason: "budgetAfterDrops" },
        ]),
      ),
    ).toBe(false);
    expect(
      passNeedsRetry(
        unlanded([
          { index: 0, op: retitle(), reason: "owned" },
          { index: 1, op: rewriteNow(), reason: "rejected" },
        ]),
      ),
    ).toBe(true);
    expect(
      passNeedsRetry(
        unlanded([
          { index: 0, op: retitle(), reason: "duplicate" },
          { index: 1, op: rewriteNow(), reason: "unsupported" },
        ]),
      ),
    ).toBe(true);
    expect(passNeedsRetry(unlanded([]))).toBe(true);
    expect(
      passNeedsRetry({
        ...unlanded(HELD_BACK),
        applied: { ...NOTHING_APPLIED, dropped: HELD_BACK, conflicted: true },
      }),
    ).toBe(true);
  });

  it("leaves a pass that committed a revision, said no change or submitted nothing", () => {
    const committed = {
      result: passResult(passContext(), OPS),
      applied: { ...NOTHING_APPLIED, revisionId: Option.some("revision_1") },
    };
    const noChange = {
      result: {
        ...passResult(passContext(), []),
        outcome: StoryWriterOutcome.NoChange({ reason: "nothing_new" }),
      },
      applied: NOTHING_APPLIED,
    };
    const empty = { result: passResult(passContext(), []), applied: NOTHING_APPLIED };

    expect(unappliedOps(committed)).toStrictEqual(Option.none());
    expect(unappliedOps(noChange)).toStrictEqual(Option.none());
    expect(unappliedOps(empty)).toStrictEqual(Option.none());
    expect(passNeedsRetry(committed)).toBe(false);
    expect(
      passNeedsRetry({ ...committed, applied: { ...committed.applied, conflicted: true } }),
    ).toBe(true);
  });
});

interface ReportedOptions {
  readonly row: StoryTaskLogRow;
  readonly dropped: ReadonlyArray<StoryOpDropped>;
}

const reported = ({ row, dropped }: ReportedOptions) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;

    return yield* Effect.gen(function* () {
      const id = yield* recordStoryTaskCall({ row, privacy: false });

      yield* reportUnappliedPass({
        result: { ...passResult(passContext(), OPS), taskLogId: Option.some(id) },
        dropped,
        ops: OPS.length,
      });

      return yield* log.rows;
    }).pipe(Effect.provide(log.layer));
  });

describe("reportUnappliedPass", () => {
  it.effect(
    "turns the writer call's accepted task log row into an unapplied one with drop codes",
    () =>
      Effect.gen(function* () {
        const rows = yield* reported({ row: WRITER_ROW, dropped: DROPPED });

        expect(rows).toStrictEqual([
          { ...WRITER_ROW, outcome: "unapplied", problems: ["unsupported: 2", "conflict: 1"] },
        ]);
      }),
  );

  it.effect("settles a pass policy held back as dropped, not unapplied", () =>
    Effect.gen(function* () {
      const rows = yield* reported({ row: WRITER_ROW, dropped: HELD_BACK });

      expect(rows).toStrictEqual([
        {
          ...WRITER_ROW,
          outcome: "dropped",
          problems: ["owned: 1", "uncovered: 1", "duplicate: 1"],
        },
      ]);
    }),
  );

  it.effect("leaves a row that already settled as it was", () =>
    Effect.gen(function* () {
      const rows = yield* reported({
        row: { ...WRITER_ROW, outcome: "unavailable", problems: ["timeout"] },
        dropped: DROPPED,
      });

      expect(rows).toStrictEqual([
        { ...WRITER_ROW, outcome: "unavailable", problems: ["timeout"] },
      ]);
    }),
  );
});
