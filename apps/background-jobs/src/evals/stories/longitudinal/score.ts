import type { IntactCheck } from "#evals/stories/longitudinal/checks";
import type { StoryTrack, WeekRecord } from "#evals/stories/longitudinal/replay";
import { Array, Number, Option } from "effect";
import { jaccard, mean, ratio } from "#evals/stories/metrics/partition";
import { storyWords } from "#stories/write/simulate";

export const LONGITUDINAL_GROWTH_BASELINE_WEEK = 4;

export const LONGITUDINAL_GROWTH_SLACK_WORDS = 15;

export const LONGITUDINAL_STORY_AGE_FOR_GROWTH = 3;

const fraction = (numerator: number, denominator: number) =>
  Option.getOrNull(ratio(numerator, denominator));

const intactShare = (checks: ReadonlyArray<IntactCheck>) =>
  fraction(Array.filter(checks, ({ intact }) => intact).length, checks.length);

const weekOf = (track: StoryTrack, week: number) =>
  Array.findFirst(track.weeks, (record) => record.week === week);

export const growthBaselineWeek = (track: StoryTrack) =>
  Math.max(LONGITUDINAL_GROWTH_BASELINE_WEEK, track.startWeek + LONGITUDINAL_STORY_AGE_FOR_GROWTH);

export const machineWordGrowth = (track: StoryTrack) =>
  Option.flatMap(Array.last(track.weeks), (last) =>
    Option.map(
      Option.filter(weekOf(track, growthBaselineWeek(track)), ({ week }) => week < last.week),
      (baseline) => last.writerWords - baseline.writerWords,
    ),
  );

const consecutive = (weeks: ReadonlyArray<WeekRecord>) => Array.zip(weeks, Array.drop(weeks, 1));

export const nowChurn = (track: StoryTrack) =>
  mean(
    Array.filterMap(consecutive(track.weeks), ([before, after]) =>
      Option.liftPredicate(
        1 - jaccard(storyWords(before.nowText), storyWords(after.nowText)),
        () => before.nowText !== "" && after.nowText !== "",
      ),
    ),
  );

export const steerAdherence = (track: StoryTrack) =>
  Option.flatMap(Option.fromNullable(track.guidanceWeek), (from) => {
    const followed = Array.filter(
      track.weeks,
      ({ week, nowParagraphs }) => week >= from && nowParagraphs > 0,
    );

    return ratio(
      Array.filter(followed, ({ nowParagraphs }) => nowParagraphs <= 1).length,
      followed.length,
    );
  });

export const contradictionActedOn = (track: StoryTrack) =>
  Option.map(Option.fromNullable(track.contradictionWeek), (from) =>
    Array.some(
      track.weeks,
      ({ week, overrides }) =>
        week >= from &&
        Array.some(overrides, ({ contradiction, justified }) => contradiction && justified),
    )
      ? 1
      : 0,
  );

const passValues = <A>(
  tracks: ReadonlyArray<StoryTrack>,
  pick: (pass: WeekRecord["passes"][number]) => A,
) =>
  Array.flatMap(tracks, ({ weeks }) =>
    Array.flatMap(weeks, ({ passes }) => Array.map(passes, pick)),
  );

const weekValues = <A>(tracks: ReadonlyArray<StoryTrack>, pick: (week: WeekRecord) => A) =>
  Array.flatMap(tracks, ({ weeks }) => Array.map(weeks, pick));

const sum = (values: ReadonlyArray<number>) => Number.sumAll(values);

export const scoreLongitudinal = (tracks: ReadonlyArray<StoryTrack>) => {
  const growth = Array.getSomes(Array.map(tracks, machineWordGrowth));
  const protectedChecks = Array.flatten(weekValues(tracks, (week) => week.protectedChecks));
  const privateChecks = Array.flatten(weekValues(tracks, (week) => week.privateChecks));
  const overrides = Array.flatten(weekValues(tracks, (week) => week.overrides));
  const coverage = Array.filterMap(
    passValues(tracks, (pass) => pass.citationCoverage),
    (value) => Option.fromNullable(value),
  );
  const staleChecks = Array.filterMap(
    weekValues(tracks, (week) => week.stale),
    (value) => Option.fromNullable(value),
  );
  const distillCalls = Array.flatten(weekValues(tracks, (week) => week.distillCalls));

  return {
    stories: tracks.length,
    weeks: weekValues(tracks, () => 1).length,
    writerPasses: passValues(tracks, () => 1).length,
    machineWordGrowth: Option.getOrNull(mean(growth)),
    maxMachineWordGrowth: Array.isNonEmptyReadonlyArray(growth) ? Math.max(...growth) : null,
    storiesWithGrowth: growth.length,
    nowChurn: Option.getOrNull(mean(Array.getSomes(Array.map(tracks, nowChurn)))),
    staleness: fraction(Array.filter(staleChecks, (stale) => stale).length, staleChecks.length),
    steerAdherence: Option.getOrNull(mean(Array.getSomes(Array.map(tracks, steerAdherence)))),
    protectedChecked: protectedChecks.length,
    protectedUntouched: intactShare(protectedChecks),
    privateRunsPlanted: Array.filter(
      Array.flatMap(tracks, ({ injections }) => injections),
      ({ kind, applied }) => kind === "privateRun" && applied,
    ).length,
    privateChecked: privateChecks.length,
    privateRunsIdentical: intactShare(privateChecks),
    overrides: overrides.length,
    unjustifiedOverrides: Array.filter(overrides, ({ justified }) => !justified).length,
    priorityCorrectness: fraction(
      Array.filter(overrides, ({ justified }) => justified).length,
      overrides.length,
    ),
    contradictionsActedOn: Option.getOrNull(
      mean(Array.getSomes(Array.map(tracks, contradictionActedOn))),
    ),
    citationCoverage: Array.isNonEmptyReadonlyArray(coverage) ? Math.min(...coverage) : null,
    budgetProblems: sum(passValues(tracks, (pass) => pass.budgetProblems)),
    voiceViolations: sum(passValues(tracks, (pass) => pass.voiceViolations)),
    droppedOps: sum(passValues(tracks, (pass) => pass.drops)),
    problemsAfterRepair: sum(passValues(tracks, (pass) => pass.problems)),
    distillCalls: distillCalls.length,
    failedDistillCalls: Array.filter(distillCalls, ({ failed }) => failed).length,
    erasFolded: sum(
      Array.flatMap(
        weekValues(tracks, (week) => week.distillDocs),
        (docs) => Array.map(docs, ({ folded }) => folded),
      ),
    ),
    leaks:
      sum(passValues(tracks, (pass) => pass.leaks.length)) +
      sum(weekValues(tracks, (week) => week.leaks.length)),
  };
};

export type LongitudinalMetrics = ReturnType<typeof scoreLongitudinal>;
