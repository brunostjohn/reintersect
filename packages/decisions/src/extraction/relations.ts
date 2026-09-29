import type { ConversationIndex } from "#conversation/index";
import type { DecidedDecisionExtraction } from "#schemas";
import type { SourceReference } from "./types";
import { Array, HashSet, Option, pipe } from "effect";
import { isAppMember } from "#conversation/types";
import { isMessageSource } from "./sources";

type RelatedMember = DecidedDecisionExtraction["relatedMembers"][number];

interface RelationCandidate {
  memberId: string;
  sourceMessageIds: readonly string[];
}

const contributedRelations = (
  index: ConversationIndex,
  item: {
    contributors: readonly { readonly memberId: string }[];
    sources: readonly SourceReference[];
  },
) =>
  Array.map(
    item.contributors,
    (contributor): RelationCandidate => ({
      memberId: contributor.memberId,
      sourceMessageIds: pipe(
        item.sources,
        Array.filter(isMessageSource),
        Array.filter((source) =>
          index.messages
            .get(source.messageId)
            .pipe(Option.exists((message) => message.authorMemberId === contributor.memberId)),
        ),
        Array.map((source) => source.messageId),
      ),
    }),
  );

export const deriveRelatedMembers = (
  index: ConversationIndex,
  extraction: Omit<DecidedDecisionExtraction, "members" | "relatedMembers" | "schemaVersion">,
) => {
  const contributorRelations = pipe(
    [
      extraction.decision,
      ...extraction.goals,
      ...extraction.evidence,
      ...extraction.options,
      ...extraction.unresolvedQuestions,
    ],
    Array.flatMap((item) => contributedRelations(index, item)),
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
    index.members.values(),
    Array.filter((member) => !isAppMember(member) && HashSet.has(relatedIds, member.memberId)),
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
