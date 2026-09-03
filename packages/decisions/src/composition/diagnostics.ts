import type { DecisionCompositionModelOutput, DecisionMember } from "#schemas";
import type { Handle } from "#transport/types";
import { Array, HashSet } from "effect";

type TextualCompositionSegment =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "member" };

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
      segment.type === "member"
        ? current
        : HashSet.union(current, HashSet.fromIterable(segment.refs)),
    );
  const summary = collectReferences(HashSet.empty(), composition.summary);
  const cited = Array.reduce(composition.context, summary, (current, section) =>
    collectReferences(current, section.content),
  );

  return Array.filter(requiredNodes, (handle) => !HashSet.has(cited, handle)).length;
};
