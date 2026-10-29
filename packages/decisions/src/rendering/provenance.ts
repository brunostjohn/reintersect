import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { DecisionGraphIndex } from "#composition/types";
import type { PreparedDecisionConversation } from "#conversation/types";
import type {
  DecisionResourcePart,
  DecisionResourceReference,
  DecisionResourceSource,
  DecisionSource,
} from "#schemas";
import type { DecisionValidationPath } from "#shared/types";
import type { ProvenanceResolver } from "./types";
import { provenanceMark, quoteExcerpt } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option, pipe } from "effect";
import { decisionEvidenceRefKey } from "#composition/evidenceReference";
import { decisionGraphNodeSourceGroups } from "#composition/graph";
import { decisionObjectReferenceKey } from "#conversation/types";
import { isMessageSource } from "#extraction/sources";
import { DecisionReferenceError } from "#shared/referenceValidation";
import { makeDecisionValidationIssue } from "#shared/validation";

interface LocatedSource {
  readonly path: DecisionValidationPath;
  readonly source: DecisionSource;
}

interface CreateProductionProvenanceResolverOptions {
  readonly conversation: PreparedDecisionConversation;
  readonly graph: DecisionGraphIndex;
}

const locateSources = (
  sources: readonly DecisionSource[],
  path: DecisionValidationPath,
): readonly LocatedSource[] =>
  Array.map(sources, (source, index) => ({ source, path: [...path, index] }));

const sourceIdentity = (source: DecisionSource) =>
  isMessageSource(source)
    ? `message:${source.messageId}:${source.quote ?? ""}`
    : `resource:${source.referenceId}:${source.partId}:${source.quote}`;

const sameSource = (left: LocatedSource, right: LocatedSource) =>
  sourceIdentity(left.source) === sourceIdentity(right.source);

const unknownReference = (path: DecisionValidationPath) =>
  new DecisionReferenceError({
    issue: makeDecisionValidationIssue({
      code: "unknown_reference",
      path,
      message: "Unknown reference",
    }),
  });

const sharingMessage = (conversation: PreparedDecisionConversation, referenceId: string) =>
  pipe(
    conversation.index.messages.values(),
    Array.findFirst((message) =>
      Array.some(
        message.content,
        (segment) =>
          segment.type === "reference" &&
          segment.kind === "resource" &&
          segment.referenceId === referenceId,
      ),
    ),
    Option.map((message) => ({ kind: message.kind, ref: message.messageId })),
    Option.getOrNull,
  );

interface LocatedResourceSource {
  readonly path: DecisionValidationPath;
  readonly source: DecisionResourceSource;
}

const resourceMark = (
  conversation: PreparedDecisionConversation,
  { path, source }: LocatedResourceSource,
): Effect.Effect<ProvenanceSource, DecisionReferenceError> =>
  pipe(
    conversation.index.references.get(
      decisionObjectReferenceKey({ kind: "resource", referenceId: source.referenceId }),
    ),
    Option.filter(
      (reference): reference is DecisionResourceReference => reference.kind === "resource",
    ),
    Effect.mapError(() => unknownReference([...path, "referenceId"])),
    Effect.flatMap((reference) =>
      pipe(
        Array.findFirst<DecisionResourcePart>(
          reference.parts,
          (part) => part.partId === source.partId,
        ),
        Effect.mapError(() => unknownReference([...path, "partId"])),
        Effect.flatMap((part) =>
          Effect.gen(function* () {
            const captured = {
              kind: "resource" as const,
              provider: reference.provider,
              ref: reference.referenceId,
              label: reference.label,
              url: reference.url,
              part: {
                partId: part.partId,
                kind: part.kind,
                url: part.url,
                author: part.author,
                bot: part.bot,
              },
              quote: source.quote,
              excerpt: quoteExcerpt(part.text, source.quote),
              via: sharingMessage(conversation, reference.referenceId),
            };

            if (reference.provider !== "reintersect") {
              return {
                ...captured,
                provider: reference.provider,
              } satisfies ProvenanceSource;
            }
            if (!("call" in part)) return yield* unknownReference([...path, "partId"]);

            return {
              ...captured,
              provider: reference.provider,
              part: { ...captured.part, kind: "transcript", call: part.call },
            } satisfies ProvenanceSource;
          }),
        ),
      ),
    ),
  );

export const createProductionProvenanceResolver = ({
  conversation,
  graph,
}: CreateProductionProvenanceResolverOptions): ProvenanceResolver => {
  const marksForLocatedSources = Effect.fn("decision.render.provenance.sources")(function* (
    sources: readonly LocatedSource[],
  ) {
    const resolved = yield* Effect.forEach(
      sources,
      ({ path, source }): Effect.Effect<ProvenanceSource, DecisionReferenceError> => {
        if (!isMessageSource(source)) return resourceMark(conversation, { path, source });

        return conversation.index.messages.get(source.messageId).pipe(
          Option.match({
            onNone: () => Effect.fail(unknownReference([...path, "messageId"])),
            onSome: (message) =>
              Effect.succeed({
                kind: message.kind,
                ref: source.messageId,
                quote: source.quote,
              } satisfies ProvenanceSource),
          }),
        );
      },
    );

    return provenanceMark(resolved);
  });

  return {
    marksForReferences: Effect.fn("decision.render.provenance.references")(function* ({
      path,
      references,
    }) {
      const located = yield* Effect.forEach(references, (reference, index) =>
        graph.nodes.get(decisionEvidenceRefKey(reference)).pipe(
          Option.match({
            onNone: () =>
              Effect.fail(
                new DecisionReferenceError({
                  issue: makeDecisionValidationIssue({
                    code: "unknown_reference",
                    path: [...path, index],
                    message: "Unknown reference",
                  }),
                }),
              ),
            onSome: (node) =>
              Effect.succeed(
                Array.flatMap(decisionGraphNodeSourceGroups(node.value), (group) =>
                  locateSources(group.sources, [...path, index, group.field]),
                ),
              ),
          }),
        ),
      );

      return yield* pipe(
        located,
        Array.flatten,
        Array.dedupeWith(sameSource),
        marksForLocatedSources,
      );
    }),
    marksForSources: ({ path, sources }) => marksForLocatedSources(locateSources(sources, path)),
  };
};
