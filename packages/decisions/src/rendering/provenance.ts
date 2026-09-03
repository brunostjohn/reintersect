import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { DecisionGraphIndex } from "#composition/types";
import type { PreparedDecisionConversation } from "#conversation/types";
import type { DecisionSource } from "#schemas";
import type { DecisionValidationPath } from "#shared/types";
import type { ProvenanceResolver } from "./types";
import { provenanceMark } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option, pipe } from "effect";
import { decisionEvidenceRefKey } from "#composition/evidenceReference";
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

const sameSource = (left: LocatedSource, right: LocatedSource) =>
  left.source.messageId === right.source.messageId && left.source.quote === right.source.quote;

export const createProductionProvenanceResolver = ({
  conversation,
  graph,
}: CreateProductionProvenanceResolverOptions): ProvenanceResolver => {
  const marksForLocatedSources = Effect.fn("decision.render.provenance.sources")(function* (
    sources: readonly LocatedSource[],
  ) {
    const resolved = yield* Effect.forEach(sources, ({ path, source }) =>
      conversation.index.messages.get(source.messageId).pipe(
        Option.match({
          onNone: () =>
            Effect.fail(
              new DecisionReferenceError({
                issue: makeDecisionValidationIssue({
                  code: "unknown_reference",
                  path: [...path, "messageId"],
                  message: "Unknown reference",
                }),
              }),
            ),
          onSome: (message) =>
            Effect.succeed({
              kind: message.kind,
              ref: source.messageId,
              quote: source.quote,
            } satisfies ProvenanceSource),
        }),
      ),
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
              Effect.succeed(locateSources(node.value.sources, [...path, index, "sources"])),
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
