import type {
  GatedConversation,
  MentionedConversationAccess,
  MentionShareAudience,
  ShareGateCircle,
  ShareGateMember,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { Array, HashSet, Match, Option, pipe } from "effect";

interface MissingReaders {
  readonly missingMembers: ReadonlyArray<ShareGateMember>;
  readonly missingCircles: ReadonlyArray<ShareGateCircle>;
}

export const memberRecipient = (
  id: string,
  user: ShareGateMember["user"] | undefined,
): ShareGateMember => ({
  kind: "member",
  id,
  name: userDisplayName(user, m.sidebar_chrome_share_gate_person_unavailable()),
  user: user ?? null,
});

const readerMemberIds = (conversation: MentionedConversationAccess) =>
  HashSet.fromIterable([conversation.ownerMemberId, ...conversation.sharedMemberIds]);

const missingReaders = (
  conversation: MentionedConversationAccess,
  audience: MentionShareAudience,
): MissingReaders =>
  Match.value(audience).pipe(
    Match.when({ kind: "circle" }, (circle) => ({
      missingMembers: Array.empty<ShareGateMember>(),
      missingCircles: Array.contains(conversation.sharedCircleIds, circle.id)
        ? Array.empty<ShareGateCircle>()
        : Array.of(circle),
    })),
    Match.when({ kind: "conversation" }, ({ members, circles }) => {
      const readers = readerMemberIds(conversation);

      return {
        missingMembers: Array.filter(members, ({ id }) => !HashSet.has(readers, id)),
        missingCircles: Array.filter(
          circles,
          ({ id }) => !Array.contains(conversation.sharedCircleIds, id),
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
          ({ missingMembers, missingCircles }) => missingMembers.length + missingCircles.length > 0,
        ),
        Option.map(({ missingMembers, missingCircles }) => ({
          id: conversation.id,
          title: conversation.title,
          canShare: conversation.ownerMemberId === viewerMemberId,
          missingMembers,
          missingCircles,
        })),
      ),
    ),
  );

export const shareableConversations = (conversations: ReadonlyArray<GatedConversation>) =>
  Array.filter(conversations, ({ canShare }) => canShare);
