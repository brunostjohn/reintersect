export interface ReactionActorUser {
  id: string;
  name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  image?: string | null;
}

export interface ReactionActor {
  id: string;
  userId?: string;
  memberId?: string;
  firstName?: string | null;
  lastName?: string | null;
  user?: ReactionActorUser | null;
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
      user?: ReactionActorUser | null;
    };
  };
}

export interface MemberReactionActorSource {
  id: string;
  emoji: string;
  member?: {
    id: string;
    user?: ReactionActorUser | null;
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

export const teamReactionActor = (reaction: TeamReactionActorSource): ReactionActor => {
  const member = reaction.createdByTeamMember?.member;
  const user = member?.user;

  return {
    id: reaction.id,
    userId: user?.id,
    memberId: member?.id,
    firstName: user?.firstName,
    lastName: user?.lastName,
    user,
  };
};

export const memberReactionActor = (reaction: MemberReactionActorSource): ReactionActor => {
  const { member } = reaction;
  const user = member?.user;

  return {
    id: reaction.id,
    userId: user?.id,
    memberId: member?.id,
    firstName: user?.firstName,
    lastName: user?.lastName,
    user,
  };
};
