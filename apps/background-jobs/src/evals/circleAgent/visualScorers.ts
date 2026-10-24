import type { ConstraintCheck } from "#evals/circleAgent/observationTypes";
import type { QuoteExpectation, VisualKind } from "#evals/circleAgent/sceneSchemas";
import type { CircleAgentEvalExpected, CircleAgentEvalInput } from "#evals/circleAgent/types";
import { checkBlockUiDocument } from "@reintersect/tiptap/isomorphic/blockUi/portable";
import { Array, Either, Match, Option, pipe } from "effect";
import { blockDraft } from "#circleAgent/visualReply/blockTrees";
import { visualReplyIssues } from "#circleAgent/visualReply/guards";
import { quotedSegmentsOf } from "#circleAgent/visualReply/quotes";
import { blockTagNameOf, scanVisualTags, tagAttr } from "#circleAgent/visualReply/tags";
import { askerIdOf } from "#evals/circleAgent/room";

const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/m;

export const scoreVisuals = (text: string, input: CircleAgentEvalInput) => {
  const tags = scanVisualTags(text);
  const mentions = {
    roster: Array.map(input.roster, ({ id, name }) => ({ memberId: id, name })),
    askerMemberId: Option.getOrElse(askerIdOf(input), () => ""),
  };
  const blockValid = (tag: (typeof tags)[number]) =>
    Option.exists(
      blockDraft(tag, mentions),
      ({ summary, tree }) => Option.isSome(summary) && Either.isRight(checkBlockUiDocument(tree)),
    );
  const kinds: ReadonlyArray<VisualKind> = Array.dedupe([
    ...Array.map(tags, ({ name }) => name),
    ...(TABLE_SEPARATOR.test(text) ? ["Table" as const] : []),
  ]);

  return {
    kinds,
    cards: Array.filterMap(tags, (tag) =>
      tag.name === "Card" ? tagAttr(tag.attrs, "href") : Option.none(),
    ),
    quotes: Array.filterMap(tags, (tag) =>
      Option.liftPredicate(tag.attrs, () => tag.name === "Quote"),
    ),
    issues: visualReplyIssues(text),
    invalidBlocks: Array.filterMap(tags, (tag) =>
      Option.filter(blockTagNameOf(tag), () => !blockValid(tag)),
    ),
  };
};

export type VisualScore = ReturnType<typeof scoreVisuals>;

const NOTHING_SHOWN: VisualScore = {
  kinds: [],
  cards: [],
  quotes: [],
  issues: [],
  invalidBlocks: [],
};

type QuoteAttrs = VisualScore["quotes"][number];

const quoteMatches = (expected: QuoteExpectation, attrs: QuoteAttrs) =>
  Match.value(expected).pipe(
    Match.when(
      { call: Match.string },
      ({ call, segment }) =>
        Option.contains(tagAttr(attrs, "call"), call) &&
        Option.exists(
          quotedSegmentsOf(attrs),
          ({ fromSeq, toSeq }) => segment >= fromSeq && segment <= toSeq,
        ),
    ),
    Match.orElse(({ message }) => Option.contains(tagAttr(attrs, "message"), message)),
  );

const kindsPass = (
  { include, includeAny, none }: NonNullable<CircleAgentEvalExpected["visuals"]>,
  kinds: ReadonlyArray<VisualKind>,
) =>
  Array.every(include ?? [], (kind) => Array.contains(kinds, kind)) &&
  Option.match(Option.fromNullable(includeAny), {
    onNone: () => true,
    onSome: (alternatives) => Array.some(alternatives, (kind) => Array.contains(kinds, kind)),
  }) &&
  (none !== true || Array.isEmptyReadonlyArray(kinds));

const describeKinds = ({
  include,
  includeAny,
  none,
}: NonNullable<CircleAgentEvalExpected["visuals"]>) =>
  none === true
    ? "none"
    : [...(include ?? []), ...Array.map(includeAny ?? [], (kind) => `${kind}?`)].join(", ");

export interface VisualConstraintsOptions {
  readonly expected: CircleAgentEvalExpected;
  readonly visual: Option.Option<VisualScore>;
}

export const visualConstraints = ({ expected, visual }: VisualConstraintsOptions) =>
  Option.match(Option.fromNullable(expected.visuals), {
    onNone: () => Array.empty<ConstraintCheck>(),
    onSome: (visuals): ReadonlyArray<ConstraintCheck> => {
      const shown = Option.getOrElse(visual, () => NOTHING_SHOWN);
      const foundCards = Array.filter(visuals.cards ?? [], (href) =>
        Array.contains(shown.cards, href),
      ).length;
      const foundQuotes = Array.filter(visuals.quotes ?? [], (quote) =>
        Array.some(shown.quotes, (attrs) => quoteMatches(quote, attrs)),
      ).length;
      const posted = Option.isSome(visual);

      return pipe(
        [
          Option.some<ConstraintCheck>({
            name: "visualKinds",
            expected: describeKinds(visuals),
            actual: shown.kinds.length,
            pass: posted && kindsPass(visuals, shown.kinds),
          }),
          Option.map(Option.fromNullable(visuals.cards), (cards) => ({
            name: "cards" as const,
            expected: cards.length,
            actual: foundCards,
            pass: foundCards === cards.length,
          })),
          Option.map(Option.fromNullable(visuals.quotes), (quotes) => ({
            name: "quotes" as const,
            expected: quotes.length,
            actual: foundQuotes,
            pass: foundQuotes === quotes.length,
          })),
          Option.some<ConstraintCheck>({
            name: "proseFirst",
            expected: 0,
            actual: Array.filter(shown.issues, (issue) => issue === "lead").length,
            pass: posted && !Array.contains(shown.issues, "lead"),
          }),
          Option.some<ConstraintCheck>({
            name: "visualLimits",
            expected: 0,
            actual: Array.filter(shown.issues, (issue) => issue !== "lead").length,
            pass: !Array.some(shown.issues, (issue) => issue !== "lead"),
          }),
          Option.some<ConstraintCheck>({
            name: "validBlocks",
            expected: 0,
            actual: shown.invalidBlocks.length,
            pass: shown.invalidBlocks.length === 0,
          }),
        ],
        Array.getSomes,
      );
    },
  });
