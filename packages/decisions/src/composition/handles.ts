import type {
  DecisionCompositionModelOutput,
  DecisionCompositionModelSegment,
  DecisionCompositionWire,
} from "#schemas";
import type { Checked, DecisionValidationPath } from "#shared/types";
import type { CompositionHandleRegistry } from "./types";
import { Array, Option } from "effect";
import { checked, makeDecisionValidationIssue } from "#shared/validation";

interface ResolveCompositionHandlesOptions {
  readonly registry: CompositionHandleRegistry;
  readonly wire: DecisionCompositionModelOutput;
}

export const resolveCompositionHandles = ({
  registry,
  wire,
}: ResolveCompositionHandlesOptions): Checked<DecisionCompositionWire> => {
  const resolveSegments = (
    segments: readonly DecisionCompositionModelSegment[],
    path: DecisionValidationPath,
  ) => {
    const results = Array.map(segments, (segment, segmentIndex) => {
      if (segment.type === "member") {
        const memberId = registry
          .resolve("member", segment.memberId)
          .pipe(Option.map((value) => value.persistentId));

        return Option.match(memberId, {
          onNone: () => ({
            segment,
            issues: [
              makeDecisionValidationIssue({
                code: "unknown_reference",
                path: [...path, segmentIndex, "memberId"],
                message: "Unknown reference",
              }),
            ],
          }),
          onSome: (persistentId) => ({
            segment: { ...segment, memberId: persistentId },
            issues: [],
          }),
        });
      }

      const references = Array.map(segment.refs, (handle, referenceIndex) =>
        Option.match(registry.resolveAny(handle), {
          onNone: () => ({
            reference: Option.none(),
            issues: [
              makeDecisionValidationIssue({
                code: "unknown_reference",
                path: [...path, segmentIndex, "refs", referenceIndex],
                message: "Unknown reference",
              }),
            ],
          }),
          onSome: ({ kind, value }) =>
            kind === "member"
              ? {
                  reference: Option.none(),
                  issues: [
                    makeDecisionValidationIssue({
                      code: "unknown_reference",
                      path: [...path, segmentIndex, "refs", referenceIndex],
                      message: "Unknown reference",
                    }),
                  ],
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
