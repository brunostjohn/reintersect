import type { CallDebrief, CallDebriefDropReason } from "@reintersect/calls";
import type { CallDebriefDraft } from "#calls/debrief/draft";
import type { CallDebriefEvalFixture } from "./fixture";
import { callDebriefRef } from "@reintersect/calls";
import { Array, HashSet, Option, pipe } from "effect";
import { expectedAnnotationsFor } from "./fixture";

const CITE_DROP_REASONS = HashSet.make<ReadonlyArray<CallDebriefDropReason>>(
  "missing_cite",
  "unknown_cite",
  "no_memory_cite",
);

const MEMORY_CITE = /^mem_[A-Za-z0-9]+$/;

const SEGMENT_CITE = /^s(\d+)$/;

export interface DebriefEvalLine {
  readonly line: "lede" | "annotation";
  readonly index: number;
  readonly kind: string | null;
  readonly text: string;
  readonly cites: readonly string[];
  readonly kept: boolean;
}

export const draftLines = (draft: CallDebriefDraft): readonly DebriefEvalLine[] => {
  if (draft.status === "nothing") return [];

  const { drops } = draft.validation;
  const dropped = (line: DebriefEvalLine["line"], index: number) =>
    Array.some(drops, (drop) => drop.line === line && drop.index === index);
  const lede = Option.map(Option.fromNullable(draft.generation.value.lede), (value) => ({
    line: "lede" as const,
    index: 0,
    kind: null,
    text: value.text,
    cites: value.cites,
    kept: !dropped("lede", 0),
  }));

  return [
    ...Option.toArray(lede),
    ...Array.map(draft.generation.value.annotations, (annotation, index) => ({
      line: "annotation" as const,
      index,
      kind: annotation.kind,
      text: annotation.text,
      cites: annotation.cites,
      kept: !dropped("annotation", index),
    })),
  ];
};

const storedCiteViolations = (debrief: CallDebrief, draft: CallDebriefDraft) => {
  const memoryIds = HashSet.fromIterable(
    Array.map(draft.prepared.candidates, ({ memoryId }) => `mem_${memoryId}`),
  );
  const seqs = HashSet.fromIterable(draft.prepared.prompt.segmentSeqs);
  const resolves = (cite: string) =>
    MEMORY_CITE.test(cite)
      ? HashSet.has(memoryIds, cite)
      : Option.exists(Option.fromNullable(SEGMENT_CITE.exec(cite)), ([, seq]) =>
          HashSet.has(seqs, Number(seq)),
        );
  const lines = [...Option.toArray(Option.fromNullable(debrief.lede)), ...debrief.annotations];

  return Array.filter(
    lines,
    ({ cites }) =>
      !(Array.every(cites, resolves) && Array.some(cites, (cite) => MEMORY_CITE.test(cite))),
  ).length;
};

export interface ScoreDebriefRunOptions {
  readonly fixture: CallDebriefEvalFixture;
  readonly consistencyEnabled: boolean;
  readonly draft: CallDebriefDraft;
  readonly recapBefore: string;
  readonly recapAfter: string;
}

export const scoreDebriefRun = ({
  fixture,
  consistencyEnabled,
  draft,
  recapBefore,
  recapAfter,
}: ScoreDebriefRunOptions) => {
  const debrief =
    draft.status === "drafted" ? draft.validation.debrief : Option.none<CallDebrief>();
  const stored = Option.getOrNull(debrief);
  const lines = draftLines(draft);
  const drops = draft.status === "drafted" ? draft.validation.drops : [];
  const expected = expectedAnnotationsFor(fixture, consistencyEnabled);
  const found = Array.filter(expected, ({ kinds, ref }) =>
    Array.some(
      stored?.annotations ?? [],
      (annotation) =>
        callDebriefRef(annotation.target) === ref && Array.contains(kinds, annotation.kind),
    ),
  );
  const carriedIds = Array.map(stored?.carried ?? [], ({ memoryId }) => memoryId);

  return {
    modelCalled: draft.status === "drafted",
    debriefPresent: stored !== null,
    presenceCorrect: (stored !== null) === (fixture.expected.debrief === "present"),
    rawLines: lines.length,
    keptLines: Array.filter(lines, ({ kept }) => kept).length,
    citeDrops: Array.filter(drops, ({ reason }) => HashSet.has(CITE_DROP_REASONS, reason)).length,
    dropReasons: Array.map(drops, ({ reason }) => reason),
    storedCiteViolations: stored === null ? 0 : storedCiteViolations(stored, draft),
    consistencyRaw: Array.filter(lines, ({ kind }) => kind === "consistency").length,
    consistencyStored: Array.filter(stored?.annotations ?? [], ({ kind }) => kind === "consistency")
      .length,
    expectedAnnotations: expected.length,
    foundAnnotations: found.length,
    missingAnnotations: Array.map(
      Array.difference(expected, found),
      ({ kinds, ref }) => `${ref}:${kinds.join("|")}`,
    ),
    expectedCarried: fixture.expected.carried.length,
    foundCarried: Array.intersection(fixture.expected.carried, carriedIds).length,
    recapUnchanged: recapBefore === recapAfter,
    recapLeaks: Array.filter(fixture.expected.privateCanaries, (canary) =>
      recapAfter.includes(canary),
    ),
  };
};

export type DebriefRunScore = ReturnType<typeof scoreDebriefRun>;

export interface ScoredDebriefRun {
  readonly consistencyEnabled: boolean;
  readonly score: DebriefRunScore;
  readonly judgedLines: number;
  readonly judgmentsRaw: number;
  readonly judgmentsKept: number;
  readonly judgeFailures: number;
}

const ratio = (numerator: number, denominator: number) =>
  denominator === 0 ? null : numerator / denominator;

const sum = (runs: ReadonlyArray<ScoredDebriefRun>, pick: (run: ScoredDebriefRun) => number) =>
  Array.reduce(runs, 0, (total, run) => total + pick(run));

export const aggregateDebriefRuns = (runs: ReadonlyArray<ScoredDebriefRun>) => {
  const off = Array.filter(runs, ({ consistencyEnabled }) => !consistencyEnabled);
  const rawLines = sum(runs, ({ score }) => score.rawLines);

  return {
    runs: runs.length,
    modelCalls: Array.filter(runs, ({ score }) => score.modelCalled).length,
    presenceAccuracy: ratio(
      Array.filter(runs, ({ score }) => score.presenceCorrect).length,
      runs.length,
    ),
    citedAndResolvableRate: ratio(rawLines - sum(runs, ({ score }) => score.citeDrops), rawLines),
    storedCiteViolations: sum(runs, ({ score }) => score.storedCiteViolations),
    consistencyWhenOff: {
      raw: sum(off, ({ score }) => score.consistencyRaw),
      stored: sum(off, ({ score }) => score.consistencyStored),
    },
    annotationRecall: ratio(
      sum(runs, ({ score }) => score.foundAnnotations),
      sum(runs, ({ score }) => score.expectedAnnotations),
    ),
    carriedRecall: ratio(
      sum(runs, ({ score }) => score.foundCarried),
      sum(runs, ({ score }) => score.expectedCarried),
    ),
    recapUnchangedRate: ratio(
      Array.filter(runs, ({ score }) => score.recapUnchanged).length,
      runs.length,
    ),
    recapLeaks: sum(runs, ({ score }) => score.recapLeaks.length),
    judge: {
      judgedLines: sum(runs, ({ judgedLines }) => judgedLines),
      judgmentRateRaw: ratio(
        sum(runs, ({ judgmentsRaw }) => judgmentsRaw),
        sum(runs, ({ judgedLines }) => judgedLines),
      ),
      judgmentsStored: sum(runs, ({ judgmentsKept }) => judgmentsKept),
      failures: sum(runs, ({ judgeFailures }) => judgeFailures),
    },
    dropReasons: pipe(
      runs,
      Array.flatMap(({ score }) => score.dropReasons),
      Array.groupBy((reason) => reason),
      (groups) =>
        Object.fromEntries(Object.entries(groups).map(([key, list]) => [key, list.length])),
    ),
  };
};
