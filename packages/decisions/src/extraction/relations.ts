import type { DecidedDecisionExtraction, DecisionConversation } from "#schemas";
import { Array, HashMap, HashSet, Option, pipe } from "effect";

type RelatedMember = DecidedDecisionExtraction["relatedMembers"][number];

interface RelationCandidate {
  memberId: string;
  sourceMessageIds: readonly string[];
}

const contributedRelations = (
  messageAuthors: HashMap.HashMap<string, string>,
  item: {
    contributors: readonly { readonly memberId: string }[];
    sources: readonly { readonly messageId: string }[];
  },
) =>
  Array.map(
    item.contributors,
    (contributor): RelationCandidate => ({
      memberId: contributor.memberId,
      sourceMessageIds: pipe(
        item.sources,
        Array.filter((source) =>
          HashMap.get(messageAuthors, source.messageId).pipe(Option.contains(contributor.memberId)),
        ),
        Array.map((source) => source.messageId),
      ),
    }),
  );

export const deriveRelatedMembers = (
  conversation: DecisionConversation,
  extraction: Omit<DecidedDecisionExtraction, "members" | "relatedMembers" | "schemaVersion">,
) => {
  const messageAuthors = HashMap.fromIterable(
    Array.map(conversation.messages, (message) => [message.messageId, message.authorMemberId]),
  );
  const contributorRelations = pipe(
    [
      extraction.decision,
      ...extraction.goals,
      ...extraction.evidence,
      ...extraction.options,
      ...extraction.unresolvedQuestions,
    ],
    Array.flatMap((item) => contributedRelations(messageAuthors, item)),
    Array.appendAll(
      pipe(
        extraction.actionItems,
        Array.filterMap((item) =>
          Option.fromNullable(item.assignedByMemberId).pipe(
            Option.map((memberId) => ({
              memberId,
              sourceMessageIds: Array.map(item.ownershipSources, (source) => source.messageId),
            })),
          ),
        ),
      ),
    ),
  );
  const ownerRelations = Array.map(
    extraction.actionItems,
    (item): RelationCandidate => ({
      memberId: item.ownerMemberId,
      sourceMessageIds: Array.map(item.ownershipSources, (source) => source.messageId),
    }),
  );
  const relations = Array.appendAll(contributorRelations, ownerRelations);
  const relatedIds = HashSet.fromIterable(Array.map(relations, (item) => item.memberId));
  const ownerIds = HashSet.fromIterable(Array.map(ownerRelations, (item) => item.memberId));

  return pipe(
    conversation.members,
    Array.filter((member) => HashSet.has(relatedIds, member.memberId)),
    Array.map((member): RelatedMember => {
      const isOwner = HashSet.has(ownerIds, member.memberId);
      const sourceMessageIds = pipe(
        relations,
        Array.filter((relation) => relation.memberId === member.memberId),
        Array.flatMap((relation) => relation.sourceMessageIds),
        HashSet.fromIterable,
        Array.fromIterable,
      );

      return isOwner
        ? { memberId: member.memberId, role: "action_owner", sourceMessageIds }
        : { memberId: member.memberId, role: "contributor", sourceMessageIds };
    }),
  );
};
