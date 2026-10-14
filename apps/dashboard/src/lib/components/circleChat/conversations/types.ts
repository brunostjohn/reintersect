import type { ReactionActorUser } from "$lib/components/reactions/reactionActors";

export interface ConversationsPerson {
  readonly memberId: string;
  readonly name: string;
  readonly user: ReactionActorUser | null;
}
