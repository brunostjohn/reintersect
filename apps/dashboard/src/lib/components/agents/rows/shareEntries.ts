import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

type ConversationShareRow = Pick<
  QueryResultType<typeof queries.ai.conversations>[number],
  "memberId" | "member" | "sharedWithCircles" | "sharedWithMembers"
>;

interface AvatarStackUser {
  firstName?: string | null;
  lastName?: string | null;
  image?: string | null;
}

export type AvatarStackEntry =
  | { kind: "member"; id: string; user: AvatarStackUser | null }
  | { kind: "circle"; id: string; emoji: string | null; name: string };

interface ConversationShareFacts {
  sharedWithMembers?: readonly unknown[];
  sharedWithCircles?: readonly unknown[];
}

export const conversationHasShares = (conversation: ConversationShareFacts): boolean =>
  (conversation.sharedWithMembers?.length ?? 0) > 0 ||
  (conversation.sharedWithCircles?.length ?? 0) > 0;

export const conversationSharedWithCount = (conversation: ConversationShareFacts): number =>
  (conversation.sharedWithMembers?.length ?? 0) + (conversation.sharedWithCircles?.length ?? 0);

export const conversationShareEntries = (
  conversation: ConversationShareRow,
): AvatarStackEntry[] => {
  const owner = conversation.member
    ? [
        {
          kind: "member" as const,
          id: conversation.memberId,
          user: conversation.member.user ?? null,
        },
      ]
    : [];
  const circles = (conversation.sharedWithCircles ?? []).flatMap((grant) =>
    grant.team
      ? [
          {
            kind: "circle" as const,
            id: grant.teamId,
            emoji: grant.team.emoji ?? null,
            name: grant.team.name,
          },
        ]
      : [],
  );
  const members = (conversation.sharedWithMembers ?? []).map((grant) => ({
    kind: "member" as const,
    id: grant.memberId,
    user: grant.member?.user ?? null,
  }));

  return [...owner, ...circles, ...members];
};
