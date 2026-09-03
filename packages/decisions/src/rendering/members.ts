import type { DecisionMember } from "#schemas";
import { Array, HashSet } from "effect";

export const shortMemberName = (member: DecisionMember) => member.firstName ?? member.displayName;

export const ambiguousMemberNames = (members: readonly DecisionMember[]) => {
  const names = Array.map(members, shortMemberName);

  return HashSet.fromIterable(
    Array.filter(names, (name) => Array.filter(names, (other) => other === name).length > 1),
  );
};
