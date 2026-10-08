import type { AvatarStackEntry } from "$lib/components/agents/rows/shareEntries";
import type { ShareUser } from "$lib/components/agents/sharing/types";

export interface ShareGateMember {
  readonly kind: "member";
  readonly id: string;
  readonly name: string;
  readonly user: ShareUser | null;
}

export type ShareGateCircle = Extract<AvatarStackEntry, { kind: "circle" }>;

export type ShareGateRecipient = ShareGateMember | ShareGateCircle;

export interface MentionedConversationAccess {
  readonly id: string;
  readonly title: string;
  readonly ownerMemberId: string;
  readonly sharedMemberIds: ReadonlyArray<string>;
  readonly sharedCircleIds: ReadonlyArray<string>;
}

export interface ConversationAudience {
  readonly kind: "conversation";
  readonly members: ReadonlyArray<ShareGateMember>;
  readonly circles: ReadonlyArray<ShareGateCircle>;
}

export type MentionShareAudience = ShareGateCircle | ConversationAudience;

export interface GatedConversation {
  readonly id: string;
  readonly title: string;
  readonly canShare: boolean;
  readonly missingMembers: ReadonlyArray<ShareGateMember>;
  readonly missingCircles: ReadonlyArray<ShareGateCircle>;
}
