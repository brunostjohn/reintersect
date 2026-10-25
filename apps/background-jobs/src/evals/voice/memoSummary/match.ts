import type { VoiceMemoItem, VoiceMemoItemKind } from "@reintersect/voice";
import type { MemoExpectedItem } from "./fixture.ts";
import { Array, Option, Order, pipe } from "effect";
import { expectedKinds } from "./fixture.ts";

type MatchPairs = ReadonlyMap<number, number>;

interface IndexedExpected {
  readonly item: MemoExpectedItem;
  readonly index: number;
}

interface AssignOptions {
  readonly ordered: ReadonlyArray<IndexedExpected>;
  readonly predicted: ReadonlyArray<VoiceMemoItem>;
  readonly pairs: MatchPairs;
  readonly accepts: (expected: MemoExpectedItem, predicted: VoiceMemoItem) => boolean;
}

const mentions = (text: string, keywords: ReadonlyArray<string>) =>
  Array.some(keywords, (keyword) => text.toLowerCase().includes(keyword.toLowerCase()));

const fits = (expected: MemoExpectedItem, predicted: VoiceMemoItem) =>
  expectedKinds(expected).includes(predicted.kind) && mentions(predicted.text, expected.keywords);

export const scoresOwner = (expected: MemoExpectedItem, predicted: VoiceMemoItem) =>
  predicted.kind === "action" && expected.owner !== undefined;

export const scoresAddressee = (expected: MemoExpectedItem, predicted: VoiceMemoItem) =>
  (predicted.kind === "ask" || predicted.kind === "note") && expected.addressee !== undefined;

const peopleFit = (expected: MemoExpectedItem, predicted: VoiceMemoItem) =>
  (!scoresOwner(expected, predicted) || predicted.owner === expected.owner) &&
  (!scoresAddressee(expected, predicted) || predicted.addressee === expected.addressee);

const assign = ({ ordered, predicted, pairs, accepts }: AssignOptions) =>
  Array.reduce(ordered, pairs, (current, { item, index }) => {
    if (current.has(index)) return current;

    const taken = new Set(current.values());

    return Option.match(
      Array.findFirstIndex(
        predicted,
        (candidate, at) => !taken.has(at) && accepts(item, candidate),
      ),
      { onNone: () => current, onSome: (at) => new Map([...current, [index, at]]) },
    );
  });

interface MatchItemsOptions {
  readonly expected: ReadonlyArray<MemoExpectedItem>;
  readonly predicted: ReadonlyArray<VoiceMemoItem>;
}

export const matchItems = ({ expected, predicted }: MatchItemsOptions) => {
  const ordered = pipe(
    Array.map(expected, (item, index) => ({ item, index })),
    Array.sort(Order.mapInput(Order.boolean, ({ item }: IndexedExpected) => item.optional)),
  );
  const exact = assign({
    ordered,
    predicted,
    pairs: new Map(),
    accepts: (item, candidate) => fits(item, candidate) && peopleFit(item, candidate),
  });
  const pairs = assign({ ordered, predicted, pairs: exact, accepts: fits });
  const matchedPredicted = new Set(pairs.values());
  const required = Array.filter(
    Array.map(expected, (item, index) => ({ item, found: pairs.has(index) })),
    ({ item }) => !item.optional,
  );
  const indexedPredicted = Array.map(predicted, (item, at) => ({
    item,
    matched: matchedPredicted.has(at),
  }));

  const tally = (
    expects: (item: MemoExpectedItem) => boolean,
    predicts: (item: VoiceMemoItem) => boolean,
  ) => {
    const expectedHere = Array.filter(required, ({ item }) => expects(item));
    const predictedHere = Array.filter(indexedPredicted, ({ item }) => predicts(item));

    return {
      expected: expectedHere.length,
      found: Array.filter(expectedHere, ({ found }) => found).length,
      predicted: predictedHere.length,
      correct: Array.filter(predictedHere, ({ matched }) => matched).length,
    };
  };

  const tallyKind = (kind: VoiceMemoItemKind) =>
    tally(
      (item) => expectedKinds(item).includes(kind),
      (item) => item.kind === kind,
    );

  return {
    matches: Array.filterMap(expected, (item, index) =>
      Option.map(
        Option.flatMap(Option.fromNullable(pairs.get(index)), (at) => Array.get(predicted, at)),
        (found) => ({ item, found }),
      ),
    ),
    kinds: {
      note: tallyKind("note"),
      action: tallyKind("action"),
      ask: tallyKind("ask"),
      agreement: tallyKind("agreement"),
    },
    overall: tally(
      () => true,
      () => true,
    ),
    missed: Array.filterMap(required, ({ item, found }) =>
      found ? Option.none() : Option.some(item),
    ),
    unmatched: Array.filterMap(indexedPredicted, ({ item, matched }) =>
      matched ? Option.none() : Option.some(item),
    ),
  };
};
