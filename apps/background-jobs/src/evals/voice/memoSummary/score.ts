import type { VoiceMemoSummaryAnswer } from "@reintersect/voice";
import type { MemoSummaryFixture } from "./fixture.ts";
import type { PreparedMemoSummary } from "./input.ts";
import type { MemoSummaryPath } from "./types.ts";
import { Array, Option } from "effect";
import { memoResolutions } from "#voiceMemos/resolved";
import { validateSummary } from "#voiceMemos/summary";
import { formatViolations, textChecks } from "./checks.ts";
import { matchItems, scoresAddressee, scoresOwner } from "./match.ts";

interface ScoreMemoSummaryOptions {
  readonly fixture: MemoSummaryFixture;
  readonly prepared: PreparedMemoSummary;
  readonly answer: VoiceMemoSummaryAnswer;
  readonly path: MemoSummaryPath;
}

const knownIndex = (indexes: ReadonlySet<number>, index: number | null) =>
  index === null || indexes.has(index);

const referenceDrops = ({
  prepared,
  answer,
}: Omit<ScoreMemoSummaryOptions, "fixture" | "path">) => {
  const { seqs, speakerIndexes, candidates, lines } = prepared;
  const handles = new Set(Array.map(candidates, ({ handle }) => handle.toLowerCase()));
  const lineSpeaker = new Map(
    Array.map(lines, ({ seq, speakerIndex }) => [seq, speakerIndex] as const),
  );
  const citedItems = Array.filter(answer.items, ({ segmentSeq }) => seqs.has(segmentSeq));
  const count = <A>(values: ReadonlyArray<A>, failed: (value: A) => boolean) =>
    Array.filter(values, failed).length;

  return {
    itemSeqs: answer.items.length - citedItems.length,
    itemSpeakers: count(
      answer.items,
      ({ speaker, owner, addressee }) =>
        !(
          knownIndex(speakerIndexes, speaker) &&
          knownIndex(speakerIndexes, owner) &&
          knownIndex(speakerIndexes, addressee)
        ),
    ),
    topicSeqs: count(
      Array.flatMap(answer.topics, ({ segmentSeqs }) => segmentSeqs),
      (seq) => !seqs.has(seq),
    ),
    resolvedHandles: count(answer.resolved, ({ item }) => !handles.has(item.trim().toLowerCase())),
    resolvedSeqs: count(answer.resolved, ({ segmentSeq }) => !seqs.has(segmentSeq)),
    speakerMismatch: count(
      citedItems,
      ({ speaker, segmentSeq }) => lineSpeaker.get(segmentSeq) !== speaker,
    ),
    fieldMisuse: count(
      answer.items,
      ({ kind, owner, addressee }) =>
        (kind !== "action" && owner !== null) ||
        ((kind === "action" || kind === "agreement") && addressee !== null),
    ),
  };
};

export const scoreMemoSummary = ({ fixture, prepared, answer, path }: ScoreMemoSummaryOptions) => {
  const { resolved, ...raw } = answer;
  const summary = validateSummary({
    summary: raw,
    seqs: prepared.seqs,
    speakerIndexes: prepared.speakerIndexes,
  });
  const resolutions = memoResolutions({
    resolved,
    candidates: prepared.candidates,
    lines: prepared.lines,
  });
  const matched = matchItems({ expected: fixture.expected.items, predicted: summary.items });
  const drops = referenceDrops({ prepared, answer });
  const expectedIds = new Set(Array.map(fixture.expected.resolved, ({ id }) => id));
  const resolvedIds = new Set(Array.map(resolutions, ({ id }) => id));
  const owned = Array.filter(matched.matches, ({ item, found }) => scoresOwner(item, found));
  const addressed = Array.filter(matched.matches, ({ item, found }) =>
    scoresAddressee(item, found),
  );
  const { topics } = fixture.expected;

  return {
    path,
    kinds: matched.kinds,
    overall: matched.overall,
    owner: {
      total: owned.length,
      correct: Array.filter(owned, ({ item, found }) => found.owner === item.owner).length,
    },
    addressee: {
      total: addressed.length,
      correct: Array.filter(addressed, ({ item, found }) => found.addressee === item.addressee)
        .length,
    },
    resolved: {
      expected: expectedIds.size,
      found: Array.filter([...expectedIds], (id) => resolvedIds.has(id)).length,
      predicted: resolutions.length,
      correct: Array.filter(resolutions, ({ id }) => expectedIds.has(id)).length,
      cited: Array.filter(fixture.expected.resolved, ({ id, segmentSeqs }) =>
        Array.some(
          resolutions,
          (resolution) => resolution.id === id && segmentSeqs.includes(resolution.segmentSeq),
        ),
      ).length,
      falseIds: Array.filterMap(resolutions, ({ id }) =>
        expectedIds.has(id) ? Option.none() : Option.some(id),
      ),
    },
    topics: {
      count: summary.topics.length,
      inRange: summary.topics.length >= topics.min && summary.topics.length <= topics.max,
    },
    drops,
    invalidReferences:
      drops.itemSeqs +
      drops.itemSpeakers +
      drops.topicSeqs +
      drops.resolvedHandles +
      drops.resolvedSeqs,
    format: path === "model" ? formatViolations(summary) : [],
    text: textChecks({ fixture, summary }),
    missed: matched.missed,
    unmatched: matched.unmatched,
  };
};

export type MemoSummaryScore = ReturnType<typeof scoreMemoSummary>;
