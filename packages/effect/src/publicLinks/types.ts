import type { StoryAudienceKind } from "#schema/stories";
import type { PublicLinkShape } from "#types/publicLinkKind";

export type PublicLinkSource =
  | {
      readonly kind: "post";
      readonly postId: string;
      readonly teamId: string;
      readonly replyCount: number;
      readonly unsupported: boolean;
    }
  | {
      readonly kind: "decision";
      readonly postId: string;
      readonly teamId: string;
      readonly currentDecisionId: string;
      readonly unsupported: boolean;
    }
  | {
      readonly kind: "agentChat";
      readonly conversationId: string;
      readonly ownerMemberId: string;
      readonly eventCount: number;
    }
  | {
      readonly kind: "passport";
      readonly memberId: string;
      readonly nodeCount: number;
    }
  | {
      readonly kind: "chatMessage";
      readonly messageId: string;
      readonly teamId: string;
      readonly editedAt: number | null;
      readonly unsupported: boolean;
    }
  | {
      readonly kind: "chatConversation";
      readonly postId: string;
      readonly teamId: string;
      readonly messageCount: number;
      readonly cardRevision: number;
      readonly phaseChangedAt: number;
      readonly currentDecisionId: string | null;
      readonly unsupported: boolean;
    }
  | {
      readonly kind: "story";
      readonly storyId: string;
      readonly teamId: string | null;
      readonly audience: StoryAudienceKind;
      readonly ownerMemberId: string | null;
      readonly closed: boolean;
      readonly docRevision: number;
    };

export type PublicLinkKind = PublicLinkSource["kind"];

export type PublicLinkListKind = PublicLinkKind | "callRecap";

export type PublicLinkEntry =
  | "post_menu"
  | "feed_menu"
  | "post_chip"
  | "decision_menu"
  | "decision_chip"
  | "chat_share"
  | "passport_chrome"
  | "message_menu"
  | "message_chip"
  | "conversation_menu"
  | "conversation_chip"
  | "conversation_row_menu"
  | "story_header"
  | "story_menu";

export interface PublicLinkGateCircle {
  readonly external: boolean;
  readonly connected: boolean;
}

export type PublicLinkGateTarget =
  | {
      readonly kind: "post" | "decision";
      readonly circle: PublicLinkGateCircle;
      readonly unsupported: boolean;
    }
  | {
      readonly kind: "agentChat" | "passport";
      readonly ownerMemberId: string;
      readonly viewerMemberId: string;
    }
  | {
      readonly kind: "chatMessage" | "chatConversation";
      readonly circle: PublicLinkGateCircle;
      readonly unsupported: boolean;
      readonly chatSurface: boolean;
    }
  | {
      readonly kind: "story";
      readonly audience: StoryAudienceKind;
      readonly circle: PublicLinkGateCircle | null;
      readonly ownerMemberId: string | null;
      readonly viewerMemberId: string;
      readonly closed: boolean;
    };

export interface PublicLinkSnapshotState {
  readonly includeReplies: boolean;
  readonly sourceCountAtSnapshot: number;
  readonly decisionId: string | null;
  readonly shape: PublicLinkShape;
  readonly snapshotAt: number;
}

export type PublicLinkFreshness =
  | { readonly tag: "asOf" }
  | { readonly tag: "newReplies"; readonly count: number }
  | { readonly tag: "newMessages"; readonly count: number }
  | { readonly tag: "newThings"; readonly count: number }
  | { readonly tag: "newVersion" }
  | { readonly tag: "movedOn" }
  | { readonly tag: "edited" };
