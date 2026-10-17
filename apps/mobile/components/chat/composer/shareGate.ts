import { Array, Option } from "effect";

export interface ShareGateCircle {
  readonly kind: "circle";
  readonly id: string;
  readonly name: string;
  readonly emoji: string | null;
}

export interface MentionedConversationAccess {
  readonly id: string;
  readonly title: string;
  readonly ownerMemberId: string;
  readonly sharedCircleIds: ReadonlyArray<string>;
}

export interface GatedConversation {
  readonly id: string;
  readonly title: string;
  readonly canShare: boolean;
  readonly missingCircles: ReadonlyArray<ShareGateCircle>;
}

export interface GateOptions {
  readonly circle: ShareGateCircle;
  readonly conversations: ReadonlyArray<MentionedConversationAccess>;
  readonly viewerMemberId: string;
}

export const gatedConversations = ({ circle, conversations, viewerMemberId }: GateOptions) =>
  Array.filterMap(conversations, (conversation) =>
    Array.contains(conversation.sharedCircleIds, circle.id)
      ? Option.none<GatedConversation>()
      : Option.some({
          id: conversation.id,
          title: conversation.title,
          canShare: conversation.ownerMemberId === viewerMemberId,
          missingCircles: Array.of(circle),
        }),
  );

export const shareableConversations = (conversations: ReadonlyArray<GatedConversation>) =>
  Array.filter(conversations, ({ canShare }) => canShare);

export const everyoneLockedOut = (conversations: ReadonlyArray<GatedConversation>) =>
  shareableConversations(conversations).length === 0;
