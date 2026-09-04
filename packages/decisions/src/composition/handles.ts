import type {
  DecisionCompositionModelOutput,
  DecisionCompositionModelSegment,
  DecisionCompositionSegment,
  DecisionCompositionWire,
} from "#schemas";
import type { Checked, DecisionValidationIssue, DecisionValidationPath } from "#shared/types";
import type { CompositionHandleRegistry } from "./types";
import { Array, Option } from "effect";
import { checked, makeDecisionValidationIssue } from "#shared/validation";

interface ResolveCompositionHandlesOptions {
  readonly registry: CompositionHandleRegistry;
  readonly wire: DecisionCompositionModelOutput;
}

interface ResolvedSegmentResult {
  readonly issues: readonly DecisionValidationIssue[];
  readonly segment: DecisionCompositionSegment;
}

const unknownReferenceIssue = (path: DecisionValidationPath) =>
  makeDecisionValidationIssue({
    code: "unknown_reference",
    path,
    message: "Unknown reference",
  });

export const resolveCompositionHandles = ({
  registry,
  wire,
}: ResolveCompositionHandlesOptions): Checked<DecisionCompositionWire> => {
  const resolveSegments = (
    segments: readonly DecisionCompositionModelSegment[],
    path: DecisionValidationPath,
  ) => {
    const results = Array.map(segments, (segment, segmentIndex): ResolvedSegmentResult => {
      if (segment.type === "member") {
        const memberId = registry
          .resolve("member", segment.memberId)
          .pipe(
            Option.flatMap((value) =>
              "persistentId" in value ? Option.some(value.persistentId) : Option.none(),
            ),
          );

        return Option.match(memberId, {
          onNone: () => ({
            segment,
            issues: [unknownReferenceIssue([...path, segmentIndex, "memberId"])],
          }),
          onSome: (persistentId) => ({
            segment: { ...segment, memberId: persistentId },
            issues: [],
          }),
        });
      }

      if (segment.type === "reference") {
        const reference = registry
          .resolve("reference", segment.referenceId)
          .pipe(
            Option.flatMap((value) =>
              "reference" in value ? Option.some(value.reference) : Option.none(),
            ),
          );

        return Option.match(reference, {
          onNone: () => ({
            segment: {
              type: "reference",
              kind: "circle",
              referenceId: segment.referenceId,
            },
            issues: [unknownReferenceIssue([...path, segmentIndex, "referenceId"])],
          }),
          onSome: (resolved) => ({
            segment: {
              type: "reference",
              kind: resolved.kind,
              referenceId: resolved.referenceId,
            },
            issues: [],
          }),
        });
      }

      const references = Array.map(segment.refs, (handle, referenceIndex) =>
        Option.match(registry.resolveAny(handle), {
          onNone: () => ({
            reference: Option.none(),
            issues: [unknownReferenceIssue([...path, segmentIndex, "refs", referenceIndex])],
          }),
          onSome: ({ kind, value }) =>
            kind === "member" || kind === "reference" || !("persistentId" in value)
              ? {
                  reference: Option.none(),
                  issues: [unknownReferenceIssue([...path, segmentIndex, "refs", referenceIndex])],
                }
              : {
                  reference: Option.some({ type: kind, id: value.persistentId }),
                  issues: [],
                },
        }),
      );

      return {
        segment: {
          type: segment.type,
          text: segment.text,
          evidence: Array.filterMap(references, (result) => result.reference),
        },
        issues: Array.flatMap(references, (result) => result.issues),
      };
    });

    return {
      segments: Array.map(results, (result) => result.segment),
      issues: Array.flatMap(results, (result) => result.issues),
    };
  };

  const summary = resolveSegments(wire.summary, ["summary"]);
  const context = Array.map(wire.context, (section, sectionIndex) => {
    const content = resolveSegments(section.content, ["context", sectionIndex, "content"]);

    return { section: { ...section, content: content.segments }, issues: content.issues };
  });

  return checked(
    {
      ...wire,
      summary: summary.segments,
      context: Array.map(context, (result) => result.section),
    },
    [...summary.issues, ...Array.flatMap(context, (result) => result.issues)],
  );
};
