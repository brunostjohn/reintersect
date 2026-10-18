import type { TeamKind } from "@reintersect/effect/schema";
import type { ReactionActorUser } from "$lib/components/reactions/reactionActors";

export type CircleChatView = "chat" | "conversations" | "board" | "table" | "apps";

export type CircleTopbarPlacement = "page" | "phone";

export type CircleTopbarLoadState = "loading" | "error" | "ready";

export interface CircleChatSurfaceCircle {
  readonly kind: TeamKind | undefined;
  readonly external: boolean;
  readonly chatCapable: boolean;
}

export interface CircleTopbarCircle {
  readonly id: string;
  readonly emoji: string;
  readonly name: string;
  readonly external: boolean;
}

export interface CircleTopbarCall {
  readonly pending: boolean;
  readonly start: () => void;
}

export interface CircleTopbarSummary {
  readonly thingsThisWeek?: number;
  readonly waitingOnYou?: string;
}

export interface CircleTopbarMember {
  readonly id: string;
  readonly memberId: string;
  readonly user: ReactionActorUser | null;
  readonly external?: {
    readonly displayName: string | null;
    readonly avatarUrl: string | null;
  };
}
