import type { JSONContent } from "@tiptap/core";
import type { CardRead } from "$lib/components/circleChat/chat/streamCards.svelte";
import type { StreamCardSource } from "$lib/components/circleChat/rowSources";
import type {
  ReactionGroup,
  TeamReactionActorSource,
} from "$lib/components/reactions/reactionActors";
import type { AppStream } from "$lib/components/teams/apps/types";
import type { ZeroVirtualListController } from "$lib/components/zero";
import type { ActorIdentity, ActorSource } from "$lib/identity/actorIdentity";

export interface AppLogSourceRow {
  readonly id: string;
  readonly appStreamId: string;
  readonly commentId: string | null;
  readonly createdAt: number;
  readonly appStream?: NonNullable<ActorSource["appStream"]>;
  readonly post?: {
    readonly id: string;
    readonly title?: unknown;
    readonly aiGeneratedTitle?: string | null;
    readonly content?: unknown;
    readonly promotedAt?: number | null;
    readonly updatedAt: number;
    readonly author?: ActorSource;
    readonly reactions: ReadonlyArray<TeamReactionActorSource>;
    readonly streamEntry?: { readonly id: string };
  };
  readonly comment?: {
    readonly id: string;
    readonly content?: unknown;
    readonly updatedAt: number;
    readonly author?: ActorSource;
    readonly reactions: ReadonlyArray<TeamReactionActorSource>;
  };
}

export interface AppLogThread {
  readonly id: string;
  readonly title: string;
  readonly moved: boolean;
  readonly anchorEntryId: string | null;
}

export type AppLogReactionTarget =
  | { readonly kind: "post"; readonly postId: string }
  | { readonly kind: "comment"; readonly postId: string; readonly commentId: string };

export interface AppLogEvent {
  readonly key: string;
  readonly createdAt: number;
  readonly appStreamId: string;
  readonly identity: ActorIdentity;
  readonly name: string;
  readonly text: string;
  readonly content: JSONContent;
  readonly memoKey: string;
  readonly expandable: boolean;
  readonly thread: AppLogThread;
  readonly target: AppLogReactionTarget;
  readonly reactions: ReadonlyArray<ReactionGroup>;
}

export interface AppLogPlacedRow {
  readonly id: string;
  readonly appStreamId: string;
  readonly postId: string;
  readonly createdAt: number;
}

export type AppLogNeighbour = AppLogPlacedRow | null | undefined;

export type AppStreamsSubscribed = "all" | "none" | "some";

export type AppLogCardRead = CardRead<StreamCardSource, null>;

export interface AppStreamSubscriptions {
  readonly subscribed: AppStreamsSubscribed;
  readonly subscribedCount: number;
  readonly total: number;
  readonly streamFor: (streamId: string) => AppStream | undefined;
  readonly isSubscribed: (streamId: string) => boolean;
  readonly canSubscribe: (streamId: string) => boolean;
  readonly toggle: (streamId: string) => void;
  readonly toggleAll: () => void;
}

export type AppLogLanding = Pick<
  ZeroVirtualListController<unknown>,
  "error" | "navigationFailed" | "openingPending" | "navigationPending" | "total" | "complete"
>;
