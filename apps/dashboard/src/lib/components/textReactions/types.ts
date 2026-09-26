import type { TextAnchor } from "@reintersect/tiptap/isomorphic";
import type {
  ReactionActor,
  TeamReactionActorSource,
} from "$lib/components/reactions/reactionActors";

export type TeamReactionRow = TeamReactionActorSource;

export interface TextReactionTarget {
  kind: "post" | "reply";
  id: string;
  postId: string;
  teamId: string;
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
