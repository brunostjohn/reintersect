import type { DecisionCompositionWire, DecisionMember } from "#schemas";
import { Array } from "effect";

interface CountPlainMemberNamesInTextOptions {
  readonly composition: DecisionCompositionWire;
  readonly members: readonly DecisionMember[];
}

export const countPlainMemberNamesInText = ({
  composition,
  members,
}: CountPlainMemberNamesInTextOptions) => {
  const countSegments = (segments: typeof composition.summary) =>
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
