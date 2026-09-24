export interface MentionedConversationAccess {
  readonly id: string;
  readonly title: string;
  readonly ownerMemberId: string;
  readonly sharedMemberIds: ReadonlyArray<string>;
  readonly sharedCircleIds: ReadonlyArray<string>;
}

export interface CircleAudience {
  readonly kind: "circle";
  readonly teamId: string;
  readonly name: string;
}

export interface ConversationAudience {
  readonly kind: "conversation";
  readonly memberIds: ReadonlyArray<string>;
  readonly teamIds: ReadonlyArray<string>;
  readonly name: string;
}

export type MentionShareAudience = CircleAudience | ConversationAudience;

export interface GatedConversation {
  readonly id: string;
  readonly title: string;
  readonly canShare: boolean;
  readonly missingMemberIds: ReadonlyArray<string>;
  readonly missingTeamIds: ReadonlyArray<string>;
}
