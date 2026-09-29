import type { DecisionCompositionModelOutput, DecisionCompositionModelSegment } from "#schemas";
import type { DecisionCompositionProjection } from "./projection";
import { Array, HashMap, Match, Option } from "effect";

interface AnalyzeDecisionCompositionReferencesOptions {
  readonly composition: DecisionCompositionModelOutput;
  readonly references: DecisionCompositionProjection["references"];
}

interface ReferenceDiagnosticState {
  readonly circleSegments: number;
  readonly invalidSegments: number;
  readonly plainCircleLabels: number;
  readonly plainPostLabels: number;
  readonly plainResourceLabels: number;
  readonly postSegments: number;
  readonly resourceSegments: number;
}

interface IncrementPlainLabelsOptions {
  readonly references: DecisionCompositionProjection["references"];
  readonly state: ReferenceDiagnosticState;
  readonly text: string;
}

const incrementPlainLabels = ({ references, state, text }: IncrementPlainLabelsOptions) =>
  Array.reduce(references, state, (current, reference) => {
    const label = reference.kind === "circle" ? reference.name : reference.title;

    if (!text.includes(label)) return current;

    return Match.value(reference.kind).pipe(
      Match.when("circle", () => ({
        ...current,
        plainCircleLabels: current.plainCircleLabels + 1,
      })),
      Match.when("post", () => ({ ...current, plainPostLabels: current.plainPostLabels + 1 })),
      Match.when("resource", () => ({
        ...current,
        plainResourceLabels: current.plainResourceLabels + 1,
      })),
      Match.exhaustive,
    );
  });

interface AnalyzeSegmentsOptions {
  readonly references: DecisionCompositionProjection["references"];
  readonly referencesByHandle: HashMap.HashMap<
    string,
    DecisionCompositionProjection["references"][number]
  >;
  readonly segments: readonly DecisionCompositionModelSegment[];
  readonly state: ReferenceDiagnosticState;
}

const analyzeSegments = ({
  references,
  referencesByHandle,
  segments,
  state,
}: AnalyzeSegmentsOptions) =>
  Array.reduce(segments, state, (current, segment) => {
    if (segment.type === "text") {
      return incrementPlainLabels({ references, state: current, text: segment.text });
    }
    if (segment.type === "member") return current;

    return Option.match(HashMap.get(referencesByHandle, segment.referenceId), {
      onNone: () => ({ ...current, invalidSegments: current.invalidSegments + 1 }),
      onSome: (reference) =>
        Match.value(reference.kind).pipe(
          Match.when("circle", () => ({ ...current, circleSegments: current.circleSegments + 1 })),
          Match.when("post", () => ({ ...current, postSegments: current.postSegments + 1 })),
          Match.when("resource", () => ({
            ...current,
            resourceSegments: current.resourceSegments + 1,
          })),
          Match.exhaustive,
        ),
    });
  });

export const analyzeDecisionCompositionReferences = ({
  composition,
  references,
}: AnalyzeDecisionCompositionReferencesOptions) => {
  const referencesByHandle = HashMap.fromIterable(
    Array.map(references, (reference) => [reference.referenceId, reference] as const),
  );
  const initial: ReferenceDiagnosticState = {
    circleSegments: 0,
    invalidSegments: 0,
    plainCircleLabels: 0,
    plainPostLabels: 0,
    plainResourceLabels: 0,
    postSegments: 0,
    resourceSegments: 0,
  };
  const summary = analyzeSegments({
    references,
    referencesByHandle,
    segments: composition.summary,
    state: initial,
  });
  const result = Array.reduce(composition.context, summary, (state, section) =>
    analyzeSegments({
      references,
      referencesByHandle,
      segments: section.content,
      state,
    }),
  );

  return {
    ...result,
    suppliedCircleReferences: Array.countBy(references, (reference) => reference.kind === "circle"),
    suppliedPostReferences: Array.countBy(references, (reference) => reference.kind === "post"),
    suppliedResourceReferences: Array.countBy(
      references,
      (reference) => reference.kind === "resource",
    ),
  };
};
