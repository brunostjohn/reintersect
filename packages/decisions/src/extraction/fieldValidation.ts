import type { ConversationIndex } from "#conversation/index";
import type { DecisionResourceReference } from "#conversation/schemas";
import type { DecisionExtractionWire } from "#schemas";
import type { Checked, DecisionValidationIssue, DecisionValidationPath } from "#shared/types";
import type { DecisionSource } from "./nodeSchemas";
import type { ResolvedSource, ResourceSourceReference, SourceReference } from "./types";
import { Array, Either, Option, pipe } from "effect";
import { decisionObjectReferenceKey, isAppMember } from "#conversation/types";
import { checked, makeDecisionValidationIssue } from "#shared/validation";
import { isMessageSource, isResourceSource } from "./sources";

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

const resourceReference = (index: ConversationIndex, referenceId: string) =>
  pipe(
    index.references.get(decisionObjectReferenceKey({ kind: "resource", referenceId })),
    Option.filter(
      (reference): reference is DecisionResourceReference => reference.kind === "resource",
    ),
  );

interface SourceResolutionFailure {
  readonly field: string;
  readonly message: string;
}

const resolveResourceSource = <A extends SourceReference & ResourceSourceReference>(
  index: ConversationIndex,
  source: A,
  sourceIndex: number,
): Either.Either<ResolvedSource<A>, SourceResolutionFailure> => {
  const reference = resourceReference(index, source.referenceId);

  if (Option.isNone(reference)) {
    return Either.left({ field: "referenceId", message: "Unknown resource reference" });
  }

  return pipe(
    Array.findFirst(reference.value.parts, (part) => part.partId === source.partId),
    Option.map(
      (part): ResolvedSource<A> => ({
        kind: "resource",
        source,
        reference: reference.value,
        part,
        sourceIndex,
      }),
    ),
    Either.fromOption(() => ({ field: "partId", message: "Unknown resource part" })),
  );
};

const resolveSource = <A extends SourceReference>(
  index: ConversationIndex,
  source: A,
  sourceIndex: number,
): Either.Either<ResolvedSource<A>, SourceResolutionFailure> => {
  if (isResourceSource(source)) return resolveResourceSource(index, source, sourceIndex);
  if (isMessageSource(source)) {
    return pipe(
      index.messages.get(source.messageId),
      Option.map(
        (message): ResolvedSource<A> => ({ kind: "message", source, message, sourceIndex }),
      ),
      Either.fromOption(() => ({ field: "messageId", message: "Unknown message reference" })),
    );
  }

  return Either.left({ field: "quote", message: "Source names neither a message nor a part" });
};

export const resolveSources = <A extends SourceReference>(options: ResolveSourcesOptions<A>) => {
  const results = Array.map(options.sources, (source, sourceIndex) => ({
    sourceIndex,
    resolved: resolveSource(options.index, source, sourceIndex),
  }));

  return checked(
    Array.filterMap(results, ({ resolved }) => Either.getRight(resolved)),
    Array.filterMap(results, ({ resolved, sourceIndex }) =>
      Option.map(Either.getLeft(resolved), ({ field, message }) =>
        makeDecisionValidationIssue({
          code: "unknown_reference",
          path: [...options.path, sourceIndex, field],
          message,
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
          (resolved) =>
            resolved.kind === "message" && resolved.message.authorMemberId === contributor.memberId,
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

const resolvedText = <A extends SourceReference>(resolved: ResolvedSource<A>) =>
  resolved.kind === "message" ? resolved.message.text : resolved.part.text;

export const validateSourceQuotes = <A extends SourceReference>(
  options: ValidateSourceQuotesOptions<A>,
): readonly DecisionValidationIssue[] =>
  Array.filterMap(options.sources, (resolved) =>
    pipe(
      Option.fromNullable(resolved.source.quote),
      Option.filter(
        (quote) => !normalizeQuoteText(resolvedText(resolved)).includes(normalizeQuoteText(quote)),
      ),
      Option.map(() =>
        makeDecisionValidationIssue({
          code: "quote_mismatch",
          path: [...options.path, resolved.sourceIndex, "quote"],
          message:
            resolved.kind === "message"
              ? "Quote does not appear verbatim in its cited message"
              : "Quote does not appear verbatim in its cited resource part",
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

export const validateCallAdoption = (options: ValidateQuotedSourcesOptions) => {
  const sources = resolveSources(options).value;
  const citesCall = Array.some(
    sources,
    (resolved) => resolved.kind === "resource" && resolved.reference.provider === "reintersect",
  );
  const citesMember = Array.some(sources, (resolved) => {
    if (resolved.source.quote === null) return false;
    if (resolved.kind === "message") {
      return Option.exists(
        options.index.members.get(resolved.message.authorMemberId),
        (member) => !isAppMember(member),
      );
    }

    return (
      resolved.reference.provider === "reintersect" &&
      "call" in resolved.part &&
      resolved.part.call.speakerKind === "member"
    );
  });

  return citesCall && !citesMember
    ? [
        makeDecisionValidationIssue({
          code: "extraction_invariant",
          path: options.path,
          message:
            "A call-backed choice requires quoted human member acceptance from a conversation message or original call transcript",
        }),
      ]
    : [];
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
