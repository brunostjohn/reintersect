import type { MemoryRecordOperation, MemoryWrite } from "@reintersect/agent-memory";
import type { FigureKeyParts } from "#memory/callMirrorProvenance";
import { memoryTokens, tokenJaccard } from "@reintersect/agent-memory";
import { Array, HashMap, HashSet, Option, Order, pipe } from "effect";
import { figureKeyOf } from "#memory/callMirrorProvenance";

const PAIRING_MIN_JACCARD = 0.5;

const SAME_FIGURE_SCORE = 1;

export interface PreviousMirrorRow {
  readonly aboutMemberId: string | null;
  readonly id: string;
  readonly keptAt: Date | null;
  readonly kind: string;
  readonly relations: ReadonlyArray<FigureKeyParts>;
  readonly tag: string | null;
  readonly text: string;
}

export interface PriorFigure {
  readonly id: string;
  readonly observedAt: Date;
}

interface PairCandidate {
  readonly index: number;
  readonly previousId: string;
  readonly score: number;
}

const byScoreDescending = Order.reverse(
  Order.mapInput(Order.number, ({ score }: PairCandidate) => score),
);

const pairScore = (write: MemoryWrite, row: PreviousMirrorRow) => {
  if (row.kind !== write.kind || row.aboutMemberId !== write.aboutMemberId) return 0;
  if (row.tag !== write.tag) return 0;

  const writeKey = figureKeyOf(write.relations);
  const rowKey = figureKeyOf(row.relations);

  if (Option.isNone(writeKey) && Option.isNone(rowKey)) {
    return tokenJaccard(memoryTokens(write.text), memoryTokens(row.text));
  }

  return Option.exists(writeKey, (key) => Option.contains(rowKey, key)) ? SAME_FIGURE_SCORE : 0;
};

const pairIndexes = (
  writes: ReadonlyArray<MemoryWrite>,
  previous: ReadonlyArray<PreviousMirrorRow>,
) =>
  pipe(
    writes,
    Array.flatMap((write, index) =>
      Array.map(
        previous,
        (row): PairCandidate => ({ index, previousId: row.id, score: pairScore(write, row) }),
      ),
    ),
    Array.filter(({ score }) => score >= PAIRING_MIN_JACCARD),
    Array.sort(byScoreDescending),
    Array.reduce(
      { byIndex: HashMap.empty<number, string>(), taken: HashSet.empty<string>() },
      (pairing, { index, previousId }) =>
        HashMap.has(pairing.byIndex, index) || HashSet.has(pairing.taken, previousId)
          ? pairing
          : {
              byIndex: HashMap.set(pairing.byIndex, index, previousId),
              taken: HashSet.add(pairing.taken, previousId),
            },
    ),
  );

export interface PairWithPreviousOptions {
  readonly callOriginAt: Date;
  readonly previous: ReadonlyArray<PreviousMirrorRow>;
  readonly priors: HashMap.HashMap<string, PriorFigure>;
  readonly writes: ReadonlyArray<MemoryWrite>;
}

export const pairWithPrevious = ({
  callOriginAt,
  previous,
  priors,
  writes,
}: PairWithPreviousOptions) => {
  const paired = pairIndexes(writes, previous);
  const kept = pipe(
    previous,
    Array.filter(({ keptAt }) => keptAt !== null),
    Array.map(({ id }) => id),
    HashSet.fromIterable,
  );
  const acrossCalls = (memory: MemoryWrite) =>
    Option.match(
      Option.flatMap(figureKeyOf(memory.relations), (key) => HashMap.get(priors, key)),
      {
        onNone: () => Option.some<MemoryRecordOperation>({ operation: "add", memory }),
        onSome: (prior) =>
          prior.observedAt < callOriginAt
            ? Option.some<MemoryRecordOperation>({
                operation: "supersede",
                supersedesId: prior.id,
                memory,
              })
            : Option.none(),
      },
    );

  return {
    operations: pipe(
      writes,
      Array.filterMap((memory, index) =>
        Option.match(HashMap.get(paired.byIndex, index), {
          onNone: () => acrossCalls(memory),
          onSome: (supersedesId) =>
            HashSet.has(kept, supersedesId)
              ? Option.none()
              : Option.some<MemoryRecordOperation>({
                  operation: "supersede",
                  supersedesId,
                  memory,
                }),
        }),
      ),
    ),
    unpairedIds: pipe(
      previous,
      Array.filter(({ id }) => !(HashSet.has(paired.taken, id) || HashSet.has(kept, id))),
      Array.map(({ id }) => id),
    ),
  };
};
