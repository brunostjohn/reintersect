import type { DecisionExtractionWire } from "./schemas";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { requireDecisionReference } from "./referenceValidation";
import { DecisionExtractionShapeError } from "./validationError";

type DecidedWire = Extract<DecisionExtractionWire, { outcome: "decided" }>;

interface ValidateSourcesOptions {
  messageIds: HashSet.HashSet<string>;
  field: string;
  sourceMessageIds: readonly string[];
}

interface NormalizeActionItemsOptions {
  actionItems: readonly DecidedWire["actionItems"][number][];
}

interface ValidateReviewTriggerOptions {
  field: string;
  messageIds: HashSet.HashSet<string>;
  messageText: HashMap.HashMap<string, string>;
  reviewTrigger: DecidedWire["reviewTriggers"][number];
}

export const validateSources = Effect.fn("decision.validateSources")(function* (
  options: ValidateSourcesOptions,
) {
  yield* Effect.forEach(options.sourceMessageIds, (messageId) =>
    requireDecisionReference({
      references: options.messageIds,
      field: options.field,
      value: messageId,
    }),
  );
});

interface NormalizeContributorsOptions {
  contributors: readonly { readonly memberId: string; readonly kind: string }[];
  field: string;
  memberIds: HashSet.HashSet<string>;
  messageAuthors: HashMap.HashMap<string, string>;
  sourceMessageIds: readonly string[];
}

/**
 * A contributor is kept when they authored at least one cited source. Unlike the single-attribution
 * rule it replaces, a node whose sources span several members keeps every member who spoke rather
 * than collapsing to nobody — decisions and options are multi-party by nature.
 */
export const normalizeContributors = Effect.fn("decision.normalizeContributors")(function* (
  options: NormalizeContributorsOptions,
) {
  yield* Effect.forEach(options.contributors, (contributor) =>
    requireDecisionReference({
      references: options.memberIds,
      field: `${options.field}.contributors.memberId`,
      value: contributor.memberId,
    }),
  );

  const sourceAuthors = HashSet.fromIterable(
    Array.filterMap(options.sourceMessageIds, (messageId) =>
      HashMap.get(options.messageAuthors, messageId),
    ),
  );

  return pipe(
    options.contributors,
    Array.filter((contributor) => HashSet.has(sourceAuthors, contributor.memberId)),
    Array.dedupeWith((left, right) => left.memberId === right.memberId),
  );
});

export const normalizeActionItems = (actionItems: NormalizeActionItemsOptions["actionItems"]) =>
  Array.map(actionItems, (item) => ({
    ...item,
    statement: item.statement.replace(/^will\s+/iu, ""),
  }));

export const validateReviewTrigger = Effect.fn("decision.validateReviewTrigger")(function* (
  options: ValidateReviewTriggerOptions,
) {
  yield* validateSources({
    messageIds: options.messageIds,
    field: `${options.field}.sources`,
    sourceMessageIds: Array.map(options.reviewTrigger.sources, (source) => source.messageId),
  });

  yield* validateSourceQuotes({
    field: `${options.field}.sources`,
    messageText: options.messageText,
    sources: options.reviewTrigger.sources,
  });
});

const normalizeQuoteText = (text: string) => text.replace(/\s+/gu, " ").trim().toLocaleLowerCase();

interface QuotedStatementWire {
  readonly contributors: readonly { readonly memberId: string; readonly kind: string }[];
  readonly sources: readonly { readonly messageId: string; readonly quote: string | null }[];
}

interface ValidateQuotedStatementOptions {
  field: string;
  memberIds: HashSet.HashSet<string>;
  messageAuthors: HashMap.HashMap<string, string>;
  messageIds: HashSet.HashSet<string>;
  messageText: HashMap.HashMap<string, string>;
  statement: QuotedStatementWire;
}

/**
 * Grounding for any node citing `sources`: every cited message must exist, every quote must appear
 * verbatim in the message it is attributed to, and every contributor must have authored one of
 * those messages. Decision, options and evidence all carry this shape.
 */
interface ValidateSourceQuotesOptions {
  field: string;
  messageText: HashMap.HashMap<string, string>;
  sources: readonly { readonly messageId: string; readonly quote: string | null }[];
}

export const validateSourceQuotes = Effect.fn("decision.validateSourceQuotes")(function* (
  options: ValidateSourceQuotesOptions,
) {
  yield* Effect.forEach(options.sources, (source, index) =>
    Option.match(Option.fromNullable(source.quote), {
      onNone: () => Effect.void,
      onSome: (quote) =>
        HashMap.get(options.messageText, source.messageId).pipe(
          Option.filter((text) => normalizeQuoteText(text).includes(normalizeQuoteText(quote))),
          Option.match({
            onNone: () =>
              Effect.fail(
                new DecisionExtractionShapeError({
                  field: `${options.field}.${index}.quote`,
                  reason: "Quote does not appear verbatim in its cited message",
                }),
              ),
            onSome: () => Effect.void,
          }),
        ),
    }),
  );
});

export const normalizeQuotedStatement = Effect.fn("decision.normalizeQuotedStatement")(function* <
  A extends QuotedStatementWire,
>(options: Omit<ValidateQuotedStatementOptions, "statement"> & { statement: A }) {
  const sourceMessageIds = Array.map(options.statement.sources, (source) => source.messageId);

  yield* validateSources({
    messageIds: options.messageIds,
    field: `${options.field}.sources`,
    sourceMessageIds,
  });

  yield* validateSourceQuotes({
    field: `${options.field}.sources`,
    messageText: options.messageText,
    sources: options.statement.sources,
  });

  return yield* normalizeContributors({
    contributors: options.statement.contributors,
    field: options.field,
    memberIds: options.memberIds,
    messageAuthors: options.messageAuthors,
    sourceMessageIds,
  }).pipe(Effect.map((contributors) => ({ ...options.statement, contributors })));
});
