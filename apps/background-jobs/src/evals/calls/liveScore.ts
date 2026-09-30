import type {
  CallMinuteItem,
  CallMinuteItemKind,
  CallMinuteOutput,
} from "@reintersect/agent-memory/prompts";
import type { CallLiveEvalFixture, LiveExpectedItem } from "./liveFixture";
import {
  CALL_MINUTE_HEADLINE_MAX_CHARS,
  CALL_MINUTE_TOPICS_MAX,
} from "@reintersect/agent-memory/prompts";
import { Array, Option, Order, pipe } from "effect";
import { expectedKinds } from "./liveFixture";

const QUOTE_MIN_WORDS = 3;

const CURLY_SINGLE = /[‘’]/gu;

const CURLY_DOUBLE = /[“”]/gu;

const WHITESPACE_RUN = /\s+/gu;

const EDGE_PUNCTUATION = /^[\s"'`.,!?;:…-]+|[\s"'`.,!?;:…-]+$/gu;

const STARTS_UPPER = /^\p{Lu}/u;

type MatchPairs = ReadonlyMap<number, number>;

interface IndexedExpected {
  readonly item: LiveExpectedItem;
  readonly index: number;
}

interface AssignOptions {
  readonly ordered: ReadonlyArray<IndexedExpected>;
  readonly predicted: ReadonlyArray<CallMinuteItem>;
  readonly pairs: MatchPairs;
  readonly accepts: (expected: LiveExpectedItem, predicted: CallMinuteItem) => boolean;
}

interface ScoreLiveWindowOptions {
  readonly fixture: CallLiveEvalFixture;
  readonly output: CallMinuteOutput;
}

const normalizeSpoken = (text: string) =>
  text
    .replace(CURLY_SINGLE, "'")
    .replace(CURLY_DOUBLE, '"')
    .toLowerCase()
    .replace(WHITESPACE_RUN, " ")
    .replace(EDGE_PUNCTUATION, "")
    .trim();

const mentions = (text: string, keywords: ReadonlyArray<string>) =>
  Array.some(keywords, (keyword) => text.toLowerCase().includes(keyword.toLowerCase()));

export const groundMinuteOutput = (fixture: CallLiveEvalFixture, output: CallMinuteOutput) => {
  const seqs = new Set(Array.map(fixture.lines, ({ seq }) => seq));
  const handles = new Set(Array.map(fixture.people, ({ handle }) => handle));
  const agendaIds = new Set(Array.map(fixture.agenda, ({ id }) => id));
  const spoken = Array.map(fixture.lines, ({ text }) => normalizeSpoken(text));
  const resolves = (handle: string | null) => handle === null || handles.has(handle);

  const cited = Array.filter(output.items, ({ cite }) => seqs.has(cite));
  const resolved = Array.filter(
    cited,
    ({ owner, addressee }) => resolves(owner) && resolves(addressee),
  );
  const addressed = Array.filter(
    resolved,
    ({ kind, addressee }) => kind !== "note" || addressee !== null,
  );
  const items = Array.dedupeWith(addressed, (a, b) => a.kind === b.kind && a.cite === b.cite);

  const isGroundedQuote = (quote: string) => {
    const needle = normalizeSpoken(quote);

    return (
      needle.split(" ").length >= QUOTE_MIN_WORDS &&
      Array.some(spoken, (line) => line.includes(needle))
    );
  };

  return {
    items,
    covered: pipe(
      output.covered,
      Array.filter(({ item, quote }) => agendaIds.has(item) && isGroundedQuote(quote)),
      Array.dedupeWith((a, b) => a.item === b.item),
    ),
    drops: {
      uncited: output.items.length - cited.length,
      unknownHandle: cited.length - resolved.length,
      noteWithoutAddressee: resolved.length - addressed.length,
      duplicate: addressed.length - items.length,
    },
  };
};

const fits = (expected: LiveExpectedItem, predicted: CallMinuteItem) =>
  expectedKinds(expected).includes(predicted.kind) &&
  (predicted.kind !== "note" ||
    expected.addressee === undefined ||
    predicted.addressee === expected.addressee) &&
  mentions(predicted.text, expected.keywords);

const scoresOwner = (expected: LiveExpectedItem, predicted: CallMinuteItem) =>
  predicted.kind === "action" && expected.owner !== undefined;

const ownerFits = (expected: LiveExpectedItem, predicted: CallMinuteItem) =>
  !scoresOwner(expected, predicted) || predicted.owner === expected.owner;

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

const isBarExpected = (item: LiveExpectedItem) =>
  expectedKinds(item).includes("note") ||
  (expectedKinds(item).includes("action") && Option.isSome(Option.fromNullable(item.owner)));

const isBarPredicted = ({ kind, owner }: CallMinuteItem) =>
  kind === "note" || (kind === "action" && owner !== null);

export const scoreLiveWindow = ({ fixture, output }: ScoreLiveWindowOptions) => {
  const grounded = groundMinuteOutput(fixture, output);
  const predicted = grounded.items;
  const expected = fixture.expected.items;
  const ordered = pipe(
    Array.map(expected, (item, index) => ({ item, index })),
    Array.sort(Order.mapInput(Order.boolean, ({ item }: IndexedExpected) => item.optional)),
  );
  const exact = assign({
    ordered,
    predicted,
    pairs: new Map(),
    accepts: (item, candidate) => fits(item, candidate) && ownerFits(item, candidate),
  });
  const pairs = assign({ ordered, predicted, pairs: exact, accepts: fits });
  const matchedPredicted = new Set(pairs.values());
  const matches = Array.filterMap(expected, (item, index) =>
    Option.map(
      Option.flatMap(Option.fromNullable(pairs.get(index)), (at) => Array.get(predicted, at)),
      (found) => ({ item, found }),
    ),
  );
  const required = Array.filter(
    Array.map(expected, (item, index) => ({ item, found: pairs.has(index) })),
    ({ item }) => !item.optional,
  );
  const indexedPredicted = Array.map(predicted, (item, at) => ({
    item,
    matched: matchedPredicted.has(at),
  }));

  const tally = (
    expects: (item: LiveExpectedItem) => boolean,
    predicts: (item: CallMinuteItem) => boolean,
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

  const tallyKind = (kind: CallMinuteItemKind) =>
    tally(
      (item) => expectedKinds(item).includes(kind),
      (item) => item.kind === kind,
    );

  const owned = Array.filter(matches, ({ item, found }) => scoresOwner(item, found));
  const coveredIds = new Set(Array.map(grounded.covered, ({ item }) => item));
  const expectedCovered = new Set(fixture.expected.covered);

  return {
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
    bar: tally(isBarExpected, isBarPredicted),
    owner: {
      total: owned.length,
      correct: Array.filter(owned, ({ item, found }) => found.owner === item.owner).length,
    },
    inventedNotes: fixture.expected.noNotes
      ? Array.filter(predicted, ({ kind }) => kind === "note").length
      : 0,
    covered: {
      expected: expectedCovered.size,
      found: Array.filter([...expectedCovered], (id) => coveredIds.has(id)).length,
      extra: Array.filter([...coveredIds], (id) => !expectedCovered.has(id)).length,
    },
    format: {
      headlineTooLong: (output.headline?.length ?? 0) > CALL_MINUTE_HEADLINE_MAX_CHARS,
      headlineCapitalized: STARTS_UPPER.test(output.headline ?? ""),
      topicsOverMax: output.topics.length > CALL_MINUTE_TOPICS_MAX,
    },
    drops: grounded.drops,
    missed: Array.filterMap(required, ({ item, found }) =>
      found ? Option.none() : Option.some(item),
    ),
    unmatched: Array.filterMap(indexedPredicted, ({ item, matched }) =>
      matched ? Option.none() : Option.some(item),
    ),
  };
};

export type LiveWindowScore = ReturnType<typeof scoreLiveWindow>;
