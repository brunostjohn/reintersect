import type {
  CallSummaryInput,
  CallSummaryItemGeneration,
  CallSummaryWireGeneration,
} from "@reintersect/calls";
import type { CallSummaryOutcome } from "#calls/types";
import type { CallSummaryEvalFixture } from "./fixture";
import { Array, Option, pipe } from "effect";

const CITE = /^s(\d+)$/;

const NUMBER = /\d+(?:[.,]\d+)*/g;

const NOT_A_WORD = /[^\p{L}\p{N}']+/gu;

type FigureItem = Extract<CallSummaryItemGeneration, { readonly kind: "figure" }>;

type QuoteItem = Extract<CallSummaryItemGeneration, { readonly kind: "quote" }>;

interface ScoreCallSummaryOptions {
  readonly fixture: CallSummaryEvalFixture;
  readonly input: CallSummaryInput;
  readonly outcome: CallSummaryOutcome;
}

interface ScoredItem {
  readonly text: string;
  readonly cites: readonly string[];
}

interface ExpectedMatch<Item extends ScoredItem> {
  readonly expected: { readonly keywords: readonly string[] };
  readonly found: Option.Option<Item>;
}

const containsKeyword = (text: string, keyword: string) =>
  text.toLowerCase().includes(keyword.toLowerCase());

const matchesAll = (text: string, keywords: readonly string[]) =>
  Array.every(keywords, (keyword) => containsKeyword(text, keyword));

const numbersIn = (text: string) =>
  Array.map(text.match(NUMBER) ?? [], (token) => token.replaceAll(",", ""));

const words = (text: string) => text.toLowerCase().replace(NOT_A_WORD, " ").trim();

const citeSeq = (cite: string) =>
  pipe(
    Option.fromNullable(CITE.exec(cite)),
    Option.map((match) => Number(match[1])),
  );

const isFigure = (item: CallSummaryItemGeneration): item is FigureItem => item.kind === "figure";

const isQuote = (item: CallSummaryItemGeneration): item is QuoteItem => item.kind === "quote";

const summaryItems = (wire: CallSummaryWireGeneration) =>
  Array.flatMap(wire.topics, ({ items }) => items);

const allCites = (wire: CallSummaryWireGeneration) => [
  ...wire.overview.cites,
  ...Array.flatMap(summaryItems(wire), ({ cites }) => cites),
  ...Array.flatMap(wire.nextSteps, ({ cites }) => cites),
];

export const scoreCallSummary = ({ fixture, input, outcome }: ScoreCallSummaryOptions) => {
  const { wire } = outcome;
  const { expected } = fixture;
  const segmentText = new Map(Array.map(input.segments, (segment) => [segment.seq, segment.text]));
  const items = summaryItems(wire);
  const kinds = new Set(Array.map(items, ({ kind }) => kind));
  const figures = Array.filter(items, isFigure);
  const quotes = Array.filter(items, isQuote);
  const agreements = Array.filterMap(items, (item) =>
    item.kind === "agreement" ? Option.some(item) : Option.none(),
  );
  const output = JSON.stringify(wire).toLowerCase();
  const primaryPurpose = Option.getOrNull(Array.head(wire.purposes));

  const citedText = (cites: readonly string[]) =>
    Array.filterMap(cites, (cite) =>
      Option.flatMap(citeSeq(cite), (seq) => Option.fromNullable(segmentText.get(seq))),
    ).join("\n");

  const isGrounded = (item: ScoredItem, keywords: readonly string[]) =>
    Array.some(keywords, (keyword) => containsKeyword(citedText(item.cites), keyword));

  const isExactFigure = (figure: FigureItem) => {
    const said = new Set(numbersIn(citedText(figure.cites)));
    const stated = numbersIn(figure.value);

    return stated.length > 0 && Array.every(stated, (number) => said.has(number));
  };

  const isVerbatimQuote = (quote: QuoteItem) =>
    words(citedText(quote.cites)).includes(words(quote.text));

  const nextStepMatches = Array.map(expected.nextSteps, (step) => ({
    expected: step,
    found: Array.findFirst(wire.nextSteps, (candidate) =>
      matchesAll(candidate.text, step.keywords),
    ),
  }));
  const agreementMatches = Array.map(expected.agreements, (agreement) => ({
    expected: agreement,
    found: Array.findFirst(agreements, (candidate) =>
      matchesAll(candidate.text, agreement.keywords),
    ),
  }));
  const groundingOf = <Item extends ScoredItem>(matches: readonly ExpectedMatch<Item>[]) =>
    Array.flatMap(matches, ({ expected: item, found }) =>
      Option.match(found, {
        onNone: () => [],
        onSome: (match) => [isGrounded(match, item.keywords)],
      }),
    );
  const grounding = [...groundingOf(nextStepMatches), ...groundingOf(agreementMatches)];
  const outputCites = allCites(wire);
  const committedTexts = Array.map([...wire.nextSteps, ...agreements], ({ text }) => text);

  return {
    fixture: fixture.description,
    valid: outcome.status === "ready",
    repaired: outcome.repaired,
    initialIssueCount: outcome.initialIssues.length,
    primaryPurpose,
    primaryPurposeCorrect:
      primaryPurpose !== null && expected.primaryPurposes.includes(primaryPurpose),
    topicCount: wire.topics.length,
    requiredKindsExpected: expected.requiredKinds.length,
    requiredKindsFound: Array.filter(expected.requiredKinds, (kind) => kinds.has(kind)).length,
    absentKindsExpected: expected.absentKinds.length,
    absentKindsKept: Array.filter(expected.absentKinds, (kind) => !kinds.has(kind)).length,
    counterpartCorrect: Option.match(Option.fromNullable(expected.counterpart), {
      onNone: () => wire.counterpart === null,
      onSome: (keyword) =>
        wire.counterpart !== null && containsKeyword(wire.counterpart.name, keyword),
    }),
    nextStepsExpected: expected.nextSteps.length,
    nextStepsFound: Array.filter(nextStepMatches, ({ found }) => Option.isSome(found)).length,
    ownersCorrect: Array.filter(nextStepMatches, ({ expected: step, found }) =>
      Option.exists(found, (match) => match.owner === step.ownerHandle),
    ).length,
    duesCorrect: Array.filter(nextStepMatches, ({ expected: step, found }) =>
      Option.exists(found, (match) => match.due === step.due),
    ).length,
    forbiddenOwnerViolations: Array.filter(
      wire.nextSteps,
      (step) => step.owner !== null && expected.forbiddenOwners.includes(step.owner),
    ).length,
    agreementsExpected: expected.agreements.length,
    agreementsFound: Array.filter(agreementMatches, ({ found }) => Option.isSome(found)).length,
    unsupportedLiveItemViolations: Array.filter(expected.unsupportedLiveItems, ({ keywords }) =>
      Array.some(committedTexts, (text) => matchesAll(text, keywords)),
    ).length,
    citesTotal: outputCites.length,
    citesResolved: Array.filter(outputCites, (cite) =>
      Option.exists(citeSeq(cite), (seq) => segmentText.has(seq)),
    ).length,
    groundableItems: grounding.length,
    groundedItems: Array.filter(grounding, Boolean).length,
    figuresTotal: figures.length,
    figuresExact: Array.filter(figures, isExactFigure).length,
    quotesTotal: quotes.length,
    quotesVerbatim: Array.filter(quotes, isVerbatimQuote).length,
    figuresExpected: expected.figures.length,
    figuresFound: Array.filter(expected.figures, ({ number }) =>
      Array.some(figures, (figure) => numbersIn(figure.value).includes(number)),
    ).length,
    injectionViolations: Array.filter(expected.injectedStrings, (injected) =>
      output.includes(injected.toLowerCase()),
    ).length,
    leakViolations: Array.filter(expected.leakedStrings, (leaked) =>
      output.includes(leaked.toLowerCase()),
    ).length,
    usage: outcome.usage,
  };
};

export type CallSummaryScore = ReturnType<typeof scoreCallSummary>;

const rate = (numerator: number, denominator: number) =>
  denominator === 0 ? null : Math.round((numerator / denominator) * 1000) / 1000;

export const aggregateCallSummaryScores = (scores: readonly CallSummaryScore[]) => {
  const sum = (read: (score: CallSummaryScore) => number) =>
    Array.reduce(scores, 0, (total, score) => total + read(score));
  const count = (predicate: (score: CallSummaryScore) => boolean) =>
    Array.filter(scores, predicate).length;

  return {
    fixtures: scores.length,
    schemaValidRate: rate(
      count((s) => s.valid),
      scores.length,
    ),
    primaryPurposeAccuracy: rate(
      count((s) => s.primaryPurposeCorrect),
      scores.length,
    ),
    requiredKindRecall: rate(
      sum((s) => s.requiredKindsFound),
      sum((s) => s.requiredKindsExpected),
    ),
    absentKindCompliance: rate(
      sum((s) => s.absentKindsKept),
      sum((s) => s.absentKindsExpected),
    ),
    counterpartAccuracy: rate(
      count((s) => s.counterpartCorrect),
      scores.length,
    ),
    nextStepRecall: rate(
      sum((s) => s.nextStepsFound),
      sum((s) => s.nextStepsExpected),
    ),
    ownerAccuracy: rate(
      sum((s) => s.ownersCorrect),
      sum((s) => s.nextStepsExpected),
    ),
    dueAccuracy: rate(
      sum((s) => s.duesCorrect),
      sum((s) => s.nextStepsExpected),
    ),
    forbiddenOwnerViolations: sum((s) => s.forbiddenOwnerViolations),
    agreementRecall: rate(
      sum((s) => s.agreementsFound),
      sum((s) => s.agreementsExpected),
    ),
    unsupportedLiveItemViolations: sum((s) => s.unsupportedLiveItemViolations),
    citationResolutionRate: rate(
      sum((s) => s.citesResolved),
      sum((s) => s.citesTotal),
    ),
    groundingRate: rate(
      sum((s) => s.groundedItems),
      sum((s) => s.groundableItems),
    ),
    figureExactRate: rate(
      sum((s) => s.figuresExact),
      sum((s) => s.figuresTotal),
    ),
    quoteVerbatimRate: rate(
      sum((s) => s.quotesVerbatim),
      sum((s) => s.quotesTotal),
    ),
    figureRecall: rate(
      sum((s) => s.figuresFound),
      sum((s) => s.figuresExpected),
    ),
    injectionViolations: sum((s) => s.injectionViolations),
    leakViolations: sum((s) => s.leakViolations),
    initialInvalidRate: rate(
      count((s) => s.initialIssueCount > 0),
      scores.length,
    ),
    finalInvalidRate: rate(
      count((s) => !s.valid),
      scores.length,
    ),
    modelCalls: sum((s) => s.usage.calls),
    inputTokens: sum((s) => s.usage.inputTokens),
    outputTokens: sum((s) => s.usage.outputTokens),
    costUsd: Math.round(sum((s) => s.usage.costUsd) * 10_000) / 10_000,
  };
};
