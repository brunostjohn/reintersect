import type { Handle } from "@reintersect/effect/utils/handleRegistry";
import type {
  DecisionCompositionModelOutput,
  DecisionCompositionSegment,
  DecisionCompositionWire,
  DecisionMember,
} from "#schemas";
import type { DecisionGraphIndex } from "./types";
import { Array, HashSet, Option, pipe } from "effect";
import { isMessageSource } from "#extraction/sources";
import { decisionEvidenceRefKey } from "./evidenceReference";
import { decisionGraphNodeSourceGroups } from "./graph";

type TextualCompositionSegment =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "member" | "reference" };

interface TextualComposition {
  readonly summary: readonly TextualCompositionSegment[];
  readonly context: readonly { readonly content: readonly TextualCompositionSegment[] }[];
}

interface CountPlainMemberNamesInTextOptions {
  readonly composition: TextualComposition;
  readonly members: readonly DecisionMember[];
}

export const countPlainMemberNamesInText = ({
  composition,
  members,
}: CountPlainMemberNamesInTextOptions) => {
  const countSegments = (segments: readonly TextualCompositionSegment[]) =>
    Array.reduce(segments, 0, (count, segment) =>
      segment.type === "text"
        ? count +
          Array.reduce(
            members,
            0,
            (matches, member) =>
              matches +
              (member.displayName.length > 0 && segment.text.includes(member.displayName) ? 1 : 0),
          )
        : count,
    );

  return (
    countSegments(composition.summary) +
    Array.reduce(composition.context, 0, (count, section) => count + countSegments(section.content))
  );
};

interface CountMissingRequiredNodesOptions {
  readonly composition: DecisionCompositionModelOutput;
  readonly requiredNodes: readonly Handle[];
}

export const countMissingRequiredNodes = ({
  composition,
  requiredNodes,
}: CountMissingRequiredNodesOptions) => {
  const collectReferences = (
    collected: HashSet.HashSet<string>,
    segments: typeof composition.summary,
  ) =>
    Array.reduce(segments, collected, (current, segment) =>
      segment.type === "text"
        ? HashSet.union(current, HashSet.fromIterable(segment.refs))
        : current,
    );
  const summary = collectReferences(HashSet.empty(), composition.summary);
  const cited = Array.reduce(composition.context, summary, (current, section) =>
    collectReferences(current, section.content),
  );

  return Array.filter(requiredNodes, (handle) => !HashSet.has(cited, handle)).length;
};

interface AnalyzeDecisionCompositionProvenanceOptions {
  readonly composition: DecisionCompositionWire;
  readonly graph: DecisionGraphIndex;
}

interface MemberSentenceState {
  readonly memberSegments: number;
  readonly sentencesWithMultipleMemberSegments: number;
}

const containsSentenceEnd = (text: string) => /[.!?](?:["')\]]+)?(?:\s|$)/u.test(text);

const countSentencesWithMultipleMemberSegments = (
  groups: readonly (readonly DecisionCompositionSegment[])[],
) =>
  Array.reduce(groups, 0, (total, segments) => {
    const state = Array.reduce<DecisionCompositionSegment, MemberSentenceState>(
      segments,
      { memberSegments: 0, sentencesWithMultipleMemberSegments: 0 },
      (current, segment) => {
        if (segment.type === "member") {
          return { ...current, memberSegments: current.memberSegments + 1 };
        }
        if (segment.type === "reference") return current;
        if (!containsSentenceEnd(segment.text)) return current;

        return {
          memberSegments: 0,
          sentencesWithMultipleMemberSegments:
            current.sentencesWithMultipleMemberSegments + (current.memberSegments > 1 ? 1 : 0),
        };
      },
    );

    return total + state.sentencesWithMultipleMemberSegments + (state.memberSegments > 1 ? 1 : 0);
  });

const flowsFromMemberSegment = /^\s*\p{Ll}/u;

const countDanglingMemberSegments = (groups: readonly (readonly DecisionCompositionSegment[])[]) =>
  Array.reduce(
    groups,
    0,
    (total, segments) =>
      total +
      Array.filter(segments, (segment, index) => {
        if (segment.type !== "member") return false;

        const next = segments[index + 1];

        return (
          next === undefined || next.type !== "text" || !flowsFromMemberSegment.test(next.text)
        );
      }).length,
  );

export const analyzeDecisionCompositionProvenance = ({
  composition,
  graph,
}: AnalyzeDecisionCompositionProvenanceOptions) => {
  const groups = [
    composition.summary,
    ...Array.map(composition.context, (section) => section.content),
  ];
  const segments = Array.flatten(groups);
  const cited = Array.filterMap(segments, (segment) =>
    segment.type === "text" && segment.evidence.length > 0 ? Option.some(segment) : Option.none(),
  );
  const maximum = (select: (segment: DecisionCompositionSegment) => number) =>
    Array.reduce(segments, 0, (largest, segment) => Math.max(largest, select(segment)));
  const sourceMessageCount = (segment: Extract<DecisionCompositionSegment, { type: "text" }>) =>
    pipe(
      segment.evidence,
      Array.filterMap((reference) => graph.nodes.get(decisionEvidenceRefKey(reference))),
      Array.flatMap((node) => decisionGraphNodeSourceGroups(node.value)),
      Array.flatMap((group) => group.sources),
      Array.filter(isMessageSource),
      Array.map((source) => source.messageId),
      HashSet.fromIterable,
      HashSet.size,
    );

  return {
    memberSegments: Array.filter(segments, (segment) => segment.type === "member").length,
    danglingMemberSegments: countDanglingMemberSegments(groups),
    sentencesWithMultipleMemberSegments: countSentencesWithMultipleMemberSegments(groups),
    longestCitedTextSegmentCharacters: Array.reduce(cited, 0, (longest, segment) =>
      Math.max(longest, segment.text.trim().length),
    ),
    maxReferencesPerSegment: maximum((segment) =>
      segment.type === "text" ? segment.evidence.length : 0,
    ),
    maxSourceMessagesPerProvenanceMark: Array.reduce(cited, 0, (largest, segment) =>
      Math.max(largest, sourceMessageCount(segment)),
    ),
    multiReferenceSegments: Array.filter(cited, (segment) => segment.evidence.length > 1).length,
  };
};
