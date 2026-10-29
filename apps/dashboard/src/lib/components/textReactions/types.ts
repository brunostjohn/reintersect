import type { TextAnchor } from "@reintersect/tiptap/isomorphic";
import type {
  AnchorHighlightController,
  CreateAnchorHighlightControllerOptions,
} from "@reintersect/tiptap-svelte";
import type { TextReactionSnap } from "$lib/analytics/types";
import type {
  ReactionActor,
  TeamReactionActorSource,
} from "$lib/components/reactions/reactionActors";
import type { CurrentSelectionAnchor, TextReactionPickerSource } from "./selectionAnchor.svelte.ts";

export type TeamReactionRow = TeamReactionActorSource;

export interface TextReactionSourceRow {
  id: string;
  emoji: string;
  anchor?: unknown;
}

export interface TextReactionTarget {
  kind: "post" | "reply";
  id: string;
  postId: string;
  teamId: string;
  rootReplyId: string | null;
}

export interface TextReactionGroupRow {
  emoji: string;
  actors: ReactionActor[];
  myReactionId: string | null;
}

export interface TextReactionGroup {
  key: string;
  anchor: TextAnchor;
  rows: TextReactionGroupRow[];
}

export interface TextReactionAnchorsInput {
  target: TextReactionTarget;
  reactions: readonly TeamReactionRow[];
}

export interface AnchorSurfaceReaction {
  readonly emoji: string;
  readonly anchor: TextAnchor;
  readonly source: TextReactionPickerSource;
  readonly snap: TextReactionSnap;
}

export interface AnchorSurfaceActions {
  readonly teamId: string;
  readonly canReact: (current: CurrentSelectionAnchor) => boolean;
  readonly react: (reaction: AnchorSurfaceReaction) => void;
  readonly quote?: (current: CurrentSelectionAnchor) => void;
}

export interface ConversationAnchorTarget extends TextReactionTarget {
  readonly actions: AnchorSurfaceActions;
}

export interface SurfaceAnchorTarget {
  readonly kind: "surface";
  readonly id: string;
  readonly copyHtml?: (current: CurrentSelectionAnchor) => string | undefined;
  readonly actions: AnchorSurfaceActions;
}

export type SelectionAnchorTarget = ConversationAnchorTarget | SurfaceAnchorTarget;

export type TextReactionPresentation = "member" | "guest";

export interface AnchoredReactionSurfaceInput {
  readonly id: string;
  readonly groups: readonly TextReactionGroup[];
  readonly viewerKey: string | undefined;
  readonly react?: (emoji: string, anchor: TextAnchor) => void;
  readonly unreact?: (emoji: string, anchor: TextAnchor) => void;
  readonly target?: SelectionAnchorTarget | null;
  readonly presentation?: TextReactionPresentation;
  readonly createController?: (
    options: CreateAnchorHighlightControllerOptions,
  ) => AnchorHighlightController;
}
