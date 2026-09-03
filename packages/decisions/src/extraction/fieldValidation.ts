import type { ConversationIndex } from "#conversation/index";
import type { DecisionExtractionWire } from "#schemas";
import type { Checked, DecisionValidationIssue, DecisionValidationPath } from "#shared/types";
import type { DecisionSource } from "./nodeSchemas";
import type { ResolvedSource, SourceReference } from "./types";
import { Array, Option, pipe } from "effect";
import { checked, makeDecisionValidationIssue } from "#shared/validation";

type DecidedWire = Extract<DecisionExtractionWire, { outcome: "decided" }>;

interface ResolveSourcesOptions<A extends SourceReference> {
  readonly index: ConversationIndex;
  readonly path: DecisionValidationPath;
  readonly sources: readonly A[];
}

interface NormalizeActionItemsOptions {
  actionItems: readonly DecidedWire["actionItems"][number][];
}

interface ValidateReviewTriggerOptions {
  index: ConversationIndex;
  path: DecisionValidationPath;
  reviewTrigger: DecidedWire["reviewTriggers"][number];
}

export const resolveSources = <A extends SourceReference>(options: ResolveSourcesOptions<A>) => {
  const results = Array.map(options.sources, (source, sourceIndex) => ({
    source,
    sourceIndex,
    message: options.index.messages.get(source.messageId),
  }));

  return checked(
    Array.filterMap(results, ({ message, source, sourceIndex }) =>
      Option.map(message, (resolvedMessage) => ({
        source,
        message: resolvedMessage,
        sourceIndex,
      })),
    ),
    Array.filterMap(results, ({ message, sourceIndex }) =>
      Option.isSome(message)
        ? Option.none()
        : Option.some(
            makeDecisionValidationIssue({
              code: "unknown_reference",
              path: [...options.path, sourceIndex, "messageId"],
              message: "Unknown message reference",
            }),
          ),
    ),
  );
};

interface NormalizeContributorsOptions {
  contributors: readonly {
    readonly memberId: string;
    readonly kind: string;
  }[];
  index: ConversationIndex;
  path: DecisionValidationPath;
  sources: readonly ResolvedSource<DecisionSource>[];
}

const normalizeContributors = (
  options: NormalizeContributorsOptions,
): Checked<NormalizeContributorsOptions["contributors"]> =>
  checked(
    pipe(
      options.contributors,
      Array.filter((contributor) =>
        Array.some(
          options.sources,
          ({ message }) => message.authorMemberId === contributor.memberId,
        ),
      ),
      Array.dedupeWith((left, right) => left.memberId === right.memberId),
    ),
    Array.filterMap(options.contributors, (contributor, index) =>
      options.index.members.has(contributor.memberId)
        ? Option.none()
        : Option.some(
            makeDecisionValidationIssue({
              code: "unknown_reference",
              path: [...options.path, "contributors", index, "memberId"],
              message: "Unknown member reference",
            }),
          ),
    ),
  );

export const normalizeActionItems = (actionItems: NormalizeActionItemsOptions["actionItems"]) =>
  Array.map(actionItems, (item) => ({
    ...item,
    statement: item.statement.replace(/^will\s+/iu, ""),
  }));

const normalizeQuoteText = (text: string) => text.replace(/\s+/gu, " ").trim().toLocaleLowerCase();

interface QuotedStatementWire {
  readonly contributors: readonly {
    readonly memberId: string;
    readonly kind: string;
  }[];
  readonly sources: readonly DecisionSource[];
}

interface ValidateQuotedStatementOptions {
  index: ConversationIndex;
  path: DecisionValidationPath;
  statement: QuotedStatementWire;
}

interface ValidateSourceQuotesOptions<A extends SourceReference> {
  readonly path: DecisionValidationPath;
  readonly sources: readonly ResolvedSource<A>[];
}

export const validateSourceQuotes = <A extends SourceReference>(
  options: ValidateSourceQuotesOptions<A>,
): readonly DecisionValidationIssue[] =>
  Array.filterMap(options.sources, ({ message, source, sourceIndex }) =>
    pipe(
      Option.fromNullable(source.quote),
      Option.filter(
        (quote) => !normalizeQuoteText(message.text).includes(normalizeQuoteText(quote)),
      ),
      Option.map(() =>
        makeDecisionValidationIssue({
          code: "quote_mismatch",
          path: [...options.path, sourceIndex, "quote"],
          message: "Quote does not appear verbatim in its cited message",
        }),
      ),
    ),
  );

interface ValidateQuotedSourcesOptions {
  index: ConversationIndex;
  path: DecisionValidationPath;
  sources: readonly DecisionSource[];
}

export const validateQuotedSources = (
  options: ValidateQuotedSourcesOptions,
): readonly DecisionValidationIssue[] => {
  const resolvedSources = resolveSources(options);

  return [
    ...resolvedSources.issues,
    ...validateSourceQuotes({ path: options.path, sources: resolvedSources.value }),
  ];
};

export const validateReviewTrigger = (options: ValidateReviewTriggerOptions) =>
  validateQuotedSources({
    index: options.index,
    path: [...options.path, "sources"],
    sources: options.reviewTrigger.sources,
  });

export const normalizeQuotedStatement = <A extends QuotedStatementWire>(
  options: Omit<ValidateQuotedStatementOptions, "statement"> & { statement: A },
): Checked<A> => {
  const sourcePath = [...options.path, "sources"];
  const resolvedSources = resolveSources({
    index: options.index,
    path: sourcePath,
    sources: options.statement.sources,
  });
  const quoteIssues = validateSourceQuotes({ path: sourcePath, sources: resolvedSources.value });
  const contributors = normalizeContributors({
    contributors: options.statement.contributors,
    index: options.index,
    path: options.path,
    sources: resolvedSources.value,
  });

  return checked({ ...options.statement, contributors: contributors.value }, [
    ...resolvedSources.issues,
    ...quoteIssues,
    ...contributors.issues,
  ]);
};
