import type { JSONContent } from "@tiptap/core";
import type { ActorIdentity, ActorSource } from "@/components/chat/model/actorIdentityTypes";
import type { ReactionGroup, TeamReactionActorSource } from "@/components/reactions/reactionActors";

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

export interface AppLogThreadCard {
  readonly titleText: string;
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

export type AppStreamsSubscribed = "all" | "none" | "some";
