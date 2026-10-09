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
  | "passport_chrome";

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
    };

export interface PublicLinkSnapshotState {
  readonly includeReplies: boolean;
  readonly sourceCountAtSnapshot: number;
  readonly decisionId: string | null;
}

export type PublicLinkFreshness =
  | { readonly tag: "asOf" }
  | { readonly tag: "newReplies"; readonly count: number }
  | { readonly tag: "newMessages"; readonly count: number }
  | { readonly tag: "newThings"; readonly count: number }
  | { readonly tag: "newVersion" };
