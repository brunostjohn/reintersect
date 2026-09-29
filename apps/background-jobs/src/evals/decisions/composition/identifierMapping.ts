import type { DecidedDecisionExtraction, SourceReference } from "@reintersect/decisions";
import { isMessageSource } from "@reintersect/decisions";
import { Array } from "effect";
import { deterministicDecisionEvalId } from "#evals/decisions/extraction/identifierMapping";

interface MapCompositionFixtureIdentifiersOptions {
  readonly name: string;
  readonly extraction: DecidedDecisionExtraction;
}

export const mapCompositionFixtureIdentifiers = ({
  name,
  extraction,
}: MapCompositionFixtureIdentifiersOptions): DecidedDecisionExtraction => {
  const mapId = (slug: string) => deterministicDecisionEvalId(name, slug);
  const mapSources = <A extends SourceReference>(sources: readonly A[]) =>
    Array.map(sources, (source) =>
      isMessageSource(source) ? { ...source, messageId: mapId(source.messageId) } : source,
    );
  const mapContributors = <A extends { memberId: string }>(contributors: readonly A[]) =>
    Array.map(contributors, (contributor) => ({
      ...contributor,
      memberId: mapId(contributor.memberId),
    }));
  const mapQuoted = <
    A extends {
      sources: readonly SourceReference[];
      contributors: readonly { memberId: string }[];
    },
  >(
    node: A,
  ) => ({
    ...node,
    sources: mapSources(node.sources),
    contributors: mapContributors(node.contributors),
  });
  const mapOption = (option: DecidedDecisionExtraction["options"][number]) => {
    if (option.disposition !== "chosen" && option.dispositionReason !== null) {
      return { ...mapQuoted(option), dispositionSources: mapSources(option.dispositionSources) };
    }

    return mapQuoted(option);
  };

  return {
    ...extraction,
    members: Array.map(extraction.members, (member) => ({
      ...member,
      memberId: mapId(member.memberId),
    })),
    relatedMembers: Array.map(extraction.relatedMembers, (member) => ({
      ...member,
      memberId: mapId(member.memberId),
      sourceMessageIds: Array.map(member.sourceMessageIds, mapId),
    })),
    decision: mapQuoted(extraction.decision),
    goals: Array.map(extraction.goals, (goal) => ({
      ...mapQuoted(goal),
      successCriteriaSources:
        goal.successCriteriaSources === null ? null : mapSources(goal.successCriteriaSources),
    })),
    entities: Array.map(extraction.entities, (entity) => ({
      ...entity,
      sources: mapSources(entity.sources),
    })),
    evidence: Array.map(extraction.evidence, mapQuoted),
    options: Array.map(extraction.options, mapOption),
    actionItems: Array.map(extraction.actionItems, (item) => ({
      ...item,
      ownerMemberId: mapId(item.ownerMemberId),
      assignedByMemberId: item.assignedByMemberId === null ? null : mapId(item.assignedByMemberId),
      ownershipSources: mapSources(item.ownershipSources),
    })),
    reviewTriggers: Array.map(extraction.reviewTriggers, (trigger) => ({
      ...trigger,
      sources: mapSources(trigger.sources),
    })),
    unresolvedQuestions: Array.map(extraction.unresolvedQuestions, mapQuoted),
  };
};
