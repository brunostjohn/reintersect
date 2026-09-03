import type {
  DecisionCompositionSegment,
  DecisionCompositionWire,
  DecisionEvidenceRef,
} from "#schemas";
import type { DecisionValidationIssue, DecisionValidationPath } from "#shared/types";
import type { DecisionCompositionProjection } from "./projection";
import type { DecisionGraphIndex, DecisionRefKey } from "./types";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { DecisionCompositionContext } from "#composition/context";
import { checked, finishChecked, makeDecisionValidationIssue } from "#shared/validation";
import { decisionEvidenceRefKey } from "./evidenceReference";
import { brandValidatedDecisionComposition } from "./types";

const projectedEvidenceRefs = (projection: DecisionCompositionProjection) =>
  HashSet.fromIterable([
    decisionEvidenceRefKey({ type: "decision", id: projection.governingDecision.id }),
    ...Array.map(projection.coreEvidence.goals, (item) =>
      decisionEvidenceRefKey({ type: "goal", id: item.id }),
    ),
    ...Array.map(projection.coreEvidence.evidence, (item) =>
      decisionEvidenceRefKey({ type: "evidence", id: item.id }),
    ),
    ...pipe(
      projection.alternatives,
      Array.flatMap((alternative) => [
        decisionEvidenceRefKey({ type: "option", id: alternative.option.id }),
        ...Array.map(alternative.reasonEvidence, (item) =>
          decisionEvidenceRefKey({ type: "evidence", id: item.id }),
        ),
      ]),
    ),
    ...Array.map(projection.scope.unresolvedQuestions, (item) =>
      decisionEvidenceRefKey({ type: "unresolved_question", id: item.id }),
    ),
    ...Array.map(projection.optionalContext, (item) =>
      decisionEvidenceRefKey({ type: "evidence", id: item.id }),
    ),
  ]);

const issue = (
  code: DecisionValidationIssue["code"],
  path: DecisionValidationPath,
  message: string,
) => makeDecisionValidationIssue({ code, path, message });

interface ReferenceIssuesOptions {
  readonly path: DecisionValidationPath;
  readonly projected: HashSet.HashSet<DecisionRefKey>;
  readonly reference: DecisionEvidenceRef;
}

const referenceIssues = ({ path, projected, reference }: ReferenceIssuesOptions) => {
  const key = decisionEvidenceRefKey(reference);

  return HashSet.has(projected, key) ? [] : [issue("unknown_reference", path, "Unknown reference")];
};

interface LocatedSegment {
  readonly path: DecisionValidationPath;
  readonly segment: DecisionCompositionSegment;
}

const endsSentence = (text: string) => /[.!?](?:(?:"|'|\)|\]))*\s*$/u.test(text);

const attributedClaim = (segments: readonly LocatedSegment[], memberIndex: number) =>
  pipe(
    segments.slice(memberIndex + 1),
    Array.findFirst(
      ({ segment }) =>
        segment.type === "text" &&
        (Array.isNonEmptyReadonlyArray(segment.evidence) || endsSentence(segment.text)),
    ),
    Option.filter(
      (
        located,
      ): located is LocatedSegment & {
        readonly segment: Extract<DecisionCompositionSegment, { type: "text" }>;
      } =>
        located.segment.type === "text" && Array.isNonEmptyReadonlyArray(located.segment.evidence),
    ),
  );

interface MemberAttributionIssuesOptions {
  readonly graph: DecisionGraphIndex;
  readonly memberId: string;
  readonly path: DecisionValidationPath;
  readonly projected: HashSet.HashSet<DecisionRefKey>;
  readonly segments: readonly LocatedSegment[];
  readonly segmentIndex: number;
}

const memberAttributionIssues = ({
  graph,
  memberId,
  path,
  projected,
  segments,
  segmentIndex,
}: MemberAttributionIssuesOptions) =>
  pipe(
    attributedClaim(segments, segmentIndex),
    Option.match({
      onNone: () => [
        issue(
          "unknown_reference",
          [...path, "memberId"],
          "Member is not followed by an attributed claim",
        ),
      ],
      onSome: ({ segment }) =>
        pipe(
          Option.all(
            Array.map(segment.evidence, (reference) => {
              const key = decisionEvidenceRefKey(reference);

              return HashSet.has(projected, key) ? graph.nodes.get(key) : Option.none();
            }),
          ),
          Option.match({
            onNone: () => [],
            onSome: (nodes) =>
              Array.some(nodes, (node) =>
                Array.some(
                  node.value.contributors,
                  (contributor) => contributor.memberId === memberId,
                ),
              )
                ? []
                : [
                    issue(
                      "unknown_reference",
                      [...path, "memberId"],
                      "Member did not contribute to the attributed claim",
                    ),
                  ],
          }),
        ),
    }),
  );

interface SegmentIssuesOptions {
  readonly graph: DecisionGraphIndex;
  readonly projected: HashSet.HashSet<DecisionRefKey>;
  readonly segments: readonly LocatedSegment[];
}

const segmentIssues = ({ graph, projected, segments }: SegmentIssuesOptions) =>
  Array.flatMap(segments, ({ path, segment }, segmentIndex) => {
    if (segment.type === "member") {
      if (!graph.members.has(segment.memberId)) {
        return [issue("unknown_reference", [...path, "memberId"], "Unknown reference")];
      }

      return memberAttributionIssues({
        graph,
        memberId: segment.memberId,
        path,
        projected,
        segments,
        segmentIndex,
      });
    }

    return Array.flatMap(segment.evidence, (reference, index) =>
      referenceIssues({
        path: [...path, "evidence", index],
        projected,
        reference,
      }),
    );
  });

export const decodeDecisionComposition = Effect.fn("decision.decodeComposition")(function* (
  wire: DecisionCompositionWire,
) {
  const prepared = yield* DecisionCompositionContext;

  const projected = projectedEvidenceRefs(prepared.projection);
  const summary = Array.map(wire.summary, (segment, index) => ({
    segment,
    path: ["summary", index] satisfies DecisionValidationPath,
  }));
  const context = pipe(
    wire.context,
    Array.map((section, sectionIndex) =>
      Array.map(section.content, (segment, contentIndex) => ({
        segment,
        path: ["context", sectionIndex, "content", contentIndex] satisfies DecisionValidationPath,
      })),
    ),
  );
  const issues = [
    ...segmentIssues({ graph: prepared.graph, projected, segments: summary }),
    ...Array.flatMap(context, (segments) =>
      segmentIssues({ graph: prepared.graph, projected, segments }),
    ),
  ];
  const composition = brandValidatedDecisionComposition({
    schemaVersion: "1",
    ...wire,
  });

  return yield* finishChecked(checked(composition, issues));
});
