export interface ReactionActor {
  id: string;
  userId?: string;
  memberId?: string;
  firstName?: string | null;
  lastName?: string | null;
}

export interface ReactionGroup {
  emoji: string;
  actors: ReactionActor[];
}

export interface TeamReactionActorSource {
  id: string;
  emoji: string;
  createdByTeamMember?: {
    member?: {
      id: string;
      user?: {
        id: string;
        firstName?: string | null;
        lastName?: string | null;
      };
    };
  };
}

export interface MemberReactionActorSource {
  id: string;
  emoji: string;
  member?: {
    id: string;
    user?: {
      id: string;
      firstName?: string | null;
      lastName?: string | null;
    };
  };
}

export const groupReactionActors = <T extends { emoji: string }>(
  reactions: readonly T[],
  getActor: (reaction: T) => ReactionActor,
): ReactionGroup[] => {
  const groups = new Map<string, ReactionActor[]>();

  for (const reaction of reactions) {
    const actors = groups.get(reaction.emoji) ?? [];
    actors.push(getActor(reaction));
    groups.set(reaction.emoji, actors);
  }

  return Array.from(groups, ([emoji, actors]) => ({ emoji, actors }));
};

export const teamReactionActor = (reaction: TeamReactionActorSource): ReactionActor => ({
  id: reaction.id,
  userId: reaction.createdByTeamMember?.member?.user?.id,
  memberId: reaction.createdByTeamMember?.member?.id,
  firstName: reaction.createdByTeamMember?.member?.user?.firstName,
  lastName: reaction.createdByTeamMember?.member?.user?.lastName,
});

export const memberReactionActor = (reaction: MemberReactionActorSource): ReactionActor => ({
  id: reaction.id,
  userId: reaction.member?.user?.id,
  memberId: reaction.member?.id,
  firstName: reaction.member?.user?.firstName,
  lastName: reaction.member?.user?.lastName,
});
