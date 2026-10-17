import type {
  MemberReactionActorSource,
  TeamReactionActorSource,
} from "@/components/reactions/reactionActors";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array } from "effect";
import {
  groupReactionActors,
  memberReactionActor,
  teamReactionActor,
} from "@/components/reactions/reactionActors";

export interface DirectAgentReactionSource {
  readonly id: string;
  readonly emoji: string;
  readonly actorId: string;
}

export interface DirectReactionSources {
  readonly reactions: ReadonlyArray<MemberReactionActorSource>;
  readonly agentReactions?: ReadonlyArray<DirectAgentReactionSource> | undefined;
}

export const isCircleAgentReactionActor = ({ actorId }: Pick<TeamReactionActorSource, "actorId">) =>
  actorId === CIRCLE_AGENT_ACTOR_ID;

export const groupDirectReactions = ({ reactions, agentReactions = [] }: DirectReactionSources) =>
  groupReactionActors(
    [
      ...Array.map(reactions, (reaction) => ({
        emoji: reaction.emoji,
        actor: memberReactionActor(reaction),
      })),
      ...Array.map(Array.filter(agentReactions, isCircleAgentReactionActor), (reaction) => ({
        emoji: reaction.emoji,
        actor: teamReactionActor(reaction),
      })),
    ],
    ({ actor }) => actor,
  );
