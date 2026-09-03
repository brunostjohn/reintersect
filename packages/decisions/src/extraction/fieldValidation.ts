import type { ConversationIndex } from "#conversation/index";
import type { DecisionExtractionWire } from "#schemas";
import type { Checked, DecisionValidationPath } from "#shared/types";
import type { DecisionSource } from "./nodeSchemas";
import { Array, Option, pipe } from "effect";
import { checked, makeDecisionValidationIssue } from "#shared/validation";

type DecidedWire = Extract<DecisionExtractionWire, { outcome: "decided" }>;

interface ValidateSourcesOptions {
  index: ConversationIndex;
  path: DecisionValidationPath;
  sourceMessageIds: readonly string[];
}

interface NormalizeActionItemsOptions {
  actionItems: readonly DecidedWire["actionItems"][number][];
}

interface ValidateReviewTriggerOptions {
  index: ConversationIndex;
  path: DecisionValidationPath;
  reviewTrigger: DecidedWire["reviewTriggers"][number];
}

export const validateSources = (options: ValidateSourcesOptions): Checked<void> =>
  checked(
    undefined,
    Array.filterMap(options.sourceMessageIds, (messageId, index) =>
      options.index.messages.has(messageId)
        ? Option.none()
        : Option.some(
            makeDecisionValidationIssue({
              code: "unknown_reference",
              path: [...options.path, index, "messageId"],
              message: "Unknown message reference",
            }),
          ),
    ),
  );

interface NormalizeContributorsOptions {
  contributors: readonly {
    readonly memberId: string;
    readonly kind: string;
  }[];
  index: ConversationIndex;
  path: DecisionValidationPath;
  sources: readonly DecisionSource[];
}

const normalizeContributors = (
  options: NormalizeContributorsOptions,
): Checked<NormalizeContributorsOptions["contributors"]> =>
  checked(
    pipe(
      options.contributors,
      Array.filter((contributor) =>
        Array.some(options.sources, (source) =>
          options.index.messages
            .get(source.messageId)
            .pipe(Option.exists((message) => message.authorMemberId === contributor.memberId)),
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

interface ValidateSourceQuotesOptions {
  index: ConversationIndex;
  path: DecisionValidationPath;
  sources: readonly DecisionSource[];
}

type ValidateQuotedSourcesOptions = ValidateSourceQuotesOptions;

export const validateSourceQuotes = (options: ValidateSourceQuotesOptions): Checked<void> =>
  checked(
    undefined,
    Array.filterMap(options.sources, (source, index) =>
      pipe(
        Option.fromNullable(source.quote),
        Option.flatMap((quote) =>
          options.index.messages
            .get(source.messageId)
            .pipe(
              Option.filter(
                (message) => !normalizeQuoteText(message.text).includes(normalizeQuoteText(quote)),
              ),
            ),
        ),
        Option.map(() =>
          makeDecisionValidationIssue({
            code: "quote_mismatch",
            path: [...options.path, index, "quote"],
            message: "Quote does not appear verbatim in its cited message",
          }),
        ),
      ),
    ),
  );

export const validateQuotedSources = (options: ValidateQuotedSourcesOptions): Checked<void> => {
  const sources = validateSources({
    index: options.index,
    path: options.path,
    sourceMessageIds: Array.map(options.sources, (source) => source.messageId),
  });
  const quotes = validateSourceQuotes(options);

  return checked(undefined, [...sources.issues, ...quotes.issues]);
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
  const sources = validateQuotedSources({
    index: options.index,
    path: [...options.path, "sources"],
    sources: options.statement.sources,
  });
  const contributors = normalizeContributors({
    contributors: options.statement.contributors,
    index: options.index,
    path: options.path,
    sources: options.statement.sources,
  });

  return checked({ ...options.statement, contributors: contributors.value }, [
    ...sources.issues,
    ...contributors.issues,
  ]);
};
