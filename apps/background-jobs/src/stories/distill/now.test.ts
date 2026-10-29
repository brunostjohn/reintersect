import type { StoryBlockView } from "#stories/write/types";
import type { DistillPassReport } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Option } from "effect";
import { NOTHING_APPLIED } from "#stories/write/apply";
import { block, NOW, reviseBlock, titleBlock, words } from "#stories/write/testFixtures";
import { StoryPass } from "#stories/write/types";
import { checkNow, NOTHING_TO_REFRESH, refreshCauseOf } from "./now.ts";

const at = (iso: string) => DateTime.unsafeMake(`${iso}T00:00:00.000Z`);

const nowBlock = (count: number) =>
  block("n1", { region: "now", sentences: [{ text: words(count), cites: ["a1"] }] });

const report = (
  blocks: ReadonlyArray<StoryBlockView>,
  overrides: Partial<DistillPassReport> = {},
): DistillPassReport => ({
  pass: StoryPass.Audience(),
  before: blocks,
  after: blocks,
  applied: NOTHING_APPLIED,
  erasFolded: 0,
  citationsRemoved: 0,
  costUsd: null,
  lastActivityAt: at("2026-10-20"),
  ...overrides,
});

const QUIET = { overBudget: false, stale: false, cleaned: false };

describe("checkNow", () => {
  it("calls Now stale when it hasn't changed in 14 days while its sources moved", () => {
    expect(
      checkNow({
        report: report([titleBlock, nowBlock(20)]),
        nowChangedAt: Option.some(at("2026-10-01")),
        now: NOW,
      }),
    ).toStrictEqual({ ...QUIET, stale: true });
  });

  it("leaves a recent Now, or a Now whose sources went quiet, alone", () => {
    const blocks = [titleBlock, nowBlock(20)];

    expect(
      checkNow({ report: report(blocks), nowChangedAt: Option.some(at("2026-10-15")), now: NOW }),
    ).toStrictEqual(QUIET);
    expect(
      checkNow({
        report: report(blocks, { lastActivityAt: at("2026-09-20") }),
        nowChangedAt: Option.some(at("2026-10-01")),
        now: NOW,
      }),
    ).toStrictEqual(QUIET);
  });

  it("asks for a rewrite when Now is over budget or distill removed its sentences", () => {
    const blocks = [titleBlock, nowBlock(20)];

    expect(
      checkNow({
        report: report(blocks, { after: [titleBlock, nowBlock(90)] }),
        nowChangedAt: Option.none(),
        now: NOW,
      }),
    ).toStrictEqual({ ...QUIET, overBudget: true });
    expect(
      checkNow({
        report: report(blocks, {
          applied: {
            ...NOTHING_APPLIED,
            applied: [{ index: 0, op: reviseBlock("n1"), results: [] }],
          },
        }),
        nowChangedAt: Option.none(),
        now: NOW,
      }),
    ).toStrictEqual({ ...QUIET, cleaned: true });
  });
});

describe("refreshCauseOf", () => {
  it("names one cause for the writer, citations first, and none when Now is fine", () => {
    expect(refreshCauseOf({ overBudget: true, stale: true, cleaned: true })).toStrictEqual(
      Option.some("citations"),
    );
    expect(refreshCauseOf({ ...NOTHING_TO_REFRESH, overBudget: true, stale: true })).toStrictEqual(
      Option.some("overBudget"),
    );
    expect(refreshCauseOf({ ...NOTHING_TO_REFRESH, stale: true })).toStrictEqual(
      Option.some("staleNow"),
    );
    expect(refreshCauseOf(NOTHING_TO_REFRESH)).toStrictEqual(Option.none());
  });
});
