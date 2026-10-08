import type { TextAnchor } from "@reintersect/tiptap/isomorphic";
import type { ReactionActor, TeamReactionActorSource } from "@/components/reactions/reactionActors";

export interface TextReactionSourceRow extends TeamReactionActorSource {
  anchor?: unknown;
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
