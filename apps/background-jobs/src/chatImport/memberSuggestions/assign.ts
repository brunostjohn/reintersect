import type { MatchConfidence, MatchDecision } from "#chatImport/memberSuggestions/types";
import { Array, Option, pipe, Record } from "effect";

const CONFIDENCE_RANK = {
  low: 0,
  medium: 1,
  high: 2,
} satisfies { readonly [Confidence in MatchConfidence]: number };

export interface AssignSuggestionsOptions {
  readonly decisions: ReadonlyArray<MatchDecision>;
  readonly floor: MatchConfidence;
}

const countBy = (keys: ReadonlyArray<string>) =>
  Record.map(
    Array.groupBy(keys, (key) => key),
    (group) => group.length,
  );

export const assignSuggestions = ({ decisions, floor }: AssignSuggestionsOptions) => {
  const kept = Array.filterMap(decisions, (decision) =>
    pipe(
      Option.fromNullable(decision.personId),
      Option.filter(() => CONFIDENCE_RANK[decision.confidence] >= CONFIDENCE_RANK[floor]),
      Option.map((personId) => ({ personId, memberId: decision.memberId })),
    ),
  );
  const picksPerPerson = countBy(Array.map(kept, (suggestion) => suggestion.personId));
  const picksPerMember = countBy(Array.map(kept, (suggestion) => suggestion.memberId));

  return Array.filter(
    kept,
    (suggestion) =>
      picksPerPerson[suggestion.personId] === 1 && picksPerMember[suggestion.memberId] === 1,
  );
};
