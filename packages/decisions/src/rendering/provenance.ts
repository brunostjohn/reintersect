import type { ProvenanceMarks } from "#provenance";
import type { DecidedDecisionExtraction, DecisionCompositionSegment } from "#schemas";
import { Array, HashMap, Option, pipe } from "effect";
import { decisionEvidenceRefKey } from "#composition/evidenceReference";

export type MessageKinds = HashMap.HashMap<string, "post" | "reply">;

export const sourcesMark = (
  sources: readonly { readonly messageId: string; readonly quote: string | null }[],
  kinds: MessageKinds,
): ProvenanceMarks =>
  sources.length === 0
    ? []
    : [
        {
          type: "provenance",
          attrs: {
            sources: Array.map(sources, (source) => ({
              kind: Option.getOrElse(HashMap.get(kinds, source.messageId), () => "reply" as const),
              ref: source.messageId,
              quote: source.quote,
            })),
          },
        },
      ];

export const extractionSourceMap = (extraction: DecidedDecisionExtraction) =>
  HashMap.fromIterable([
    [
      decisionEvidenceRefKey({ type: "decision", id: extraction.decision.id }),
      extraction.decision.sources,
    ] as const,
    ...Array.map(
      extraction.goals,
      (node) => [decisionEvidenceRefKey({ type: "goal", id: node.id }), node.sources] as const,
    ),
    ...Array.map(
      extraction.evidence,
      (node) => [decisionEvidenceRefKey({ type: "evidence", id: node.id }), node.sources] as const,
    ),
    ...Array.map(
      extraction.options,
      (node) => [decisionEvidenceRefKey({ type: "option", id: node.id }), node.sources] as const,
    ),
    ...Array.map(
      extraction.unresolvedQuestions,
      (node) =>
        [
          decisionEvidenceRefKey({ type: "unresolved_question", id: node.id }),
          node.sources,
        ] as const,
    ),
  ]);

export const segmentProvenanceMarks = (
  segment: Extract<DecisionCompositionSegment, { type: "text" }>,
  sources: HashMap.HashMap<
    string,
    readonly { readonly messageId: string; readonly quote: string | null }[]
  >,
  kinds: MessageKinds,
): ProvenanceMarks => {
  const cited = pipe(
    segment.evidence,
    Array.flatMap((ref) =>
      Option.getOrElse(HashMap.get(sources, decisionEvidenceRefKey(ref)), () => []),
    ),
    Array.dedupeWith(
      (left, right) => left.messageId === right.messageId && left.quote === right.quote,
    ),
  );

  return sourcesMark(cited, kinds);
};
