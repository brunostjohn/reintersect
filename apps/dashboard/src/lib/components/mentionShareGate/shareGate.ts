import type { GatedConversation, MentionedConversationAccess, MentionShareAudience } from "./types";
import { Array, HashSet, Match, Option, pipe } from "effect";

interface MissingReaders {
  readonly missingMemberIds: ReadonlyArray<string>;
  readonly missingTeamIds: ReadonlyArray<string>;
}

const readerMemberIds = (conversation: MentionedConversationAccess) =>
  HashSet.fromIterable([conversation.ownerMemberId, ...conversation.sharedMemberIds]);

const missingReaders = (
  conversation: MentionedConversationAccess,
  audience: MentionShareAudience,
): MissingReaders =>
  Match.value(audience).pipe(
    Match.when({ kind: "circle" }, ({ teamId }) => ({
      missingMemberIds: Array.empty<string>(),
      missingTeamIds: Array.contains(conversation.sharedCircleIds, teamId)
        ? Array.empty<string>()
        : Array.of(teamId),
    })),
    Match.when({ kind: "conversation" }, ({ memberIds, teamIds }) => {
      const readers = readerMemberIds(conversation);

      return {
        missingMemberIds: Array.filter(memberIds, (memberId) => !HashSet.has(readers, memberId)),
        missingTeamIds: Array.filter(
          teamIds,
          (teamId) => !Array.contains(conversation.sharedCircleIds, teamId),
        ),
      };
    }),
    Match.exhaustive,
  );

interface GateOptions {
  readonly audience: MentionShareAudience;
  readonly conversations: ReadonlyArray<MentionedConversationAccess>;
  readonly viewerMemberId: string;
}

export const gatedConversations = ({
  audience,
  conversations,
  viewerMemberId,
}: GateOptions): ReadonlyArray<GatedConversation> =>
  pipe(
    conversations,
    Array.filterMap((conversation) =>
      pipe(
        missingReaders(conversation, audience),
        Option.liftPredicate(
          ({ missingMemberIds, missingTeamIds }) =>
            missingMemberIds.length + missingTeamIds.length > 0,
        ),
        Option.map(({ missingMemberIds, missingTeamIds }) => ({
          id: conversation.id,
          title: conversation.title,
          canShare: conversation.ownerMemberId === viewerMemberId,
          missingMemberIds,
          missingTeamIds,
        })),
      ),
    ),
  );

export const shareableConversations = (conversations: ReadonlyArray<GatedConversation>) =>
  Array.filter(conversations, ({ canShare }) => canShare);
