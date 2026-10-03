import type { NormalizedProposal } from "@reintersect/slack-export/proposal";
import { Array, Equivalence, HashMap, HashSet, Option, pipe } from "effect";

const EVIDENCE_DECISIONS: ReadonlyArray<string> = ["skip:inactive", "skip:botFeed"];

const evidenceDecision = (decision: Option.Option<string>) =>
  Option.exists(decision, (value) => EVIDENCE_DECISIONS.includes(value));

const sameDecision = Option.getEquivalence(Equivalence.string);

const groupName = (proposal: NormalizedProposal, groupIndex: number) =>
  Option.match(Array.get(proposal.groups, groupIndex), {
    onNone: () => `#${groupIndex}`,
    onSome: (group) => group.name,
  });

const decisionsOf = (proposal: NormalizedProposal) =>
  HashMap.fromIterable([
    ...Array.flatMap(proposal.groups, (group) =>
      Array.map(group.channelIds, (id) => [id, `circle:${group.name}`] as const),
    ),
    ...Array.map(
      proposal.folds,
      ({ channelId, groupIndex }) =>
        [channelId, `fold:${groupName(proposal, groupIndex)}`] as const,
    ),
    ...Array.map(
      proposal.skipped,
      ({ channelId, reason }) => [channelId, `skip:${reason}`] as const,
    ),
  ]);

export const decisionChanges = (before: NormalizedProposal, after: NormalizedProposal) => {
  const was = decisionsOf(before);
  const now = decisionsOf(after);

  const changed = pipe(
    HashSet.union(HashSet.fromIterable(HashMap.keys(was)), HashSet.fromIterable(HashMap.keys(now))),
    Array.fromIterable,
    Array.map((id) => ({ was: HashMap.get(was, id), now: HashMap.get(now, id) })),
    Array.filter((decision) => !sameDecision(decision.was, decision.now)),
  );

  return {
    changed: changed.length,
    nonEvidence: Array.filter(
      changed,
      (decision) => !(evidenceDecision(decision.was) || evidenceDecision(decision.now)),
    ).length,
  };
};
