import type { ActorSource, ExternalIdentity } from "$lib/identity/actorIdentity";
import { m } from "@reintersect/copy/messages";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { decodeTextAnchor, textAnchorKey } from "@reintersect/tiptap/isomorphic";
import { Array, Either, Option, pipe } from "effect";
import { actorIdentity } from "$lib/identity/actorIdentity";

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
  actorId?: string;
  firstName?: string | null;
  lastName?: string | null;
  user?: ReactionActorUser | null;
  external?: ExternalIdentity;
  anchorKeys: readonly string[];
  hasWholeReaction: boolean;
}

export interface ReactionGroup {
  emoji: string;
  actors: ReactionActor[];
}

export interface TeamReactionActorSource {
  id: string;
  emoji: string;
  anchor?: unknown;
  actorId?: string | null;
  actor?: ActorSource | null;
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
  anchor?: unknown;
  member?: {
    id: string;
    user?: ReactionActorUser | null;
  };
}

export interface DirectAgentReactionSource {
  id: string;
  emoji: string;
  actorId: string;
}

export interface DirectReactionSources {
  readonly reactions: ReadonlyArray<MemberReactionActorSource>;
  readonly agentReactions?: ReadonlyArray<DirectAgentReactionSource> | undefined;
}

interface ReactedMember {
  id: string;
  user?: ReactionActorUser | null;
}

interface ReactionActorOptions {
  id: string;
  anchor: unknown;
  member: ReactedMember | undefined;
}

const WHOLE_REACTION_TARGET = { anchorKeys: [], hasWholeReaction: true } as const;

const reactionTarget = (anchor: unknown) =>
  Option.fromNullable(anchor).pipe(
    Option.match({
      onNone: () => WHOLE_REACTION_TARGET,
      onSome: (value) => ({
        anchorKeys: Either.match(decodeTextAnchor(value), {
          onLeft: () => [],
          onRight: (decoded) => [textAnchorKey(decoded)],
        }),
        hasWholeReaction: false,
      }),
    }),
  );

const reactionActor = ({ id, anchor, member }: ReactionActorOptions): ReactionActor => {
  const user = member?.user;

  return {
    id,
    userId: user?.id,
    memberId: member?.id,
    firstName: user?.firstName,
    lastName: user?.lastName,
    user,
    ...reactionTarget(anchor),
  };
};

const circleAgentReactionActor = ({ id, anchor }: TeamReactionActorSource): ReactionActor => ({
  id,
  actorId: CIRCLE_AGENT_ACTOR_ID,
  firstName: m.common_labels_reintersect(),
  lastName: null,
  user: null,
  ...reactionTarget(anchor),
});

const externalReactionIdentity = ({ id, actor }: TeamReactionActorSource) =>
  pipe(
    Option.fromNullable(actor),
    Option.map((source) => actorIdentity(source, { fallbackId: id })),
    Option.filter((identity): identity is ExternalIdentity => identity.kind === "external"),
  );

const externalReactionActor = (
  { id, anchor }: TeamReactionActorSource,
  external: ExternalIdentity,
): ReactionActor => ({
  id,
  actorId: external.id,
  firstName: external.name,
  lastName: null,
  user: null,
  external,
  ...reactionTarget(anchor),
});

const reactionActorIdentity = (actor: ReactionActor) =>
  actor.memberId ?? actor.userId ?? actor.actorId ?? actor.id;

export const isCircleAgentReactionActor = ({ actorId }: Pick<TeamReactionActorSource, "actorId">) =>
  actorId === CIRCLE_AGENT_ACTOR_ID;

const mergeReactionActor = (actors: readonly ReactionActor[], actor: ReactionActor) =>
  Array.findFirstIndex(
    actors,
    (candidate) => reactionActorIdentity(candidate) === reactionActorIdentity(actor),
  ).pipe(
    Option.match({
      onNone: () => Array.append(actors, actor),
      onSome: (index) =>
        Array.modify(actors, index, (existing) => ({
          ...existing,
          anchorKeys: Array.appendAll(existing.anchorKeys, actor.anchorKeys),
          hasWholeReaction: existing.hasWholeReaction || actor.hasWholeReaction,
        })),
    }),
  );

export const groupReactionActors = <T extends { emoji: string }>(
  reactions: readonly T[],
  getActor: (reaction: T) => ReactionActor,
): ReactionGroup[] =>
  Array.map(Array.dedupe(Array.map(reactions, (reaction) => reaction.emoji)), (emoji) => ({
    emoji,
    actors: Array.reduce(
      Array.filter(reactions, (reaction) => reaction.emoji === emoji),
      Array.empty<ReactionActor>(),
      (actors, reaction) => mergeReactionActor(actors, getActor(reaction)),
    ),
  }));

export const teamReactionActor = (reaction: TeamReactionActorSource): ReactionActor =>
  Option.match(externalReactionIdentity(reaction), {
    onSome: (external) => externalReactionActor(reaction, external),
    onNone: () =>
      isCircleAgentReactionActor(reaction)
        ? circleAgentReactionActor(reaction)
        : reactionActor({
            id: reaction.id,
            anchor: reaction.anchor,
            member: reaction.createdByTeamMember?.member,
          }),
  });

export const memberReactionActor = (reaction: MemberReactionActorSource): ReactionActor =>
  reactionActor({ id: reaction.id, anchor: reaction.anchor, member: reaction.member });

export const groupDirectReactions = ({ reactions, agentReactions = [] }: DirectReactionSources) =>
  groupReactionActors(
    [
      ...Array.map(reactions, (reaction) => ({
        emoji: reaction.emoji,
        actor: memberReactionActor(reaction),
      })),
      ...Array.map(Array.filter(agentReactions, isCircleAgentReactionActor), (reaction) => ({
        emoji: reaction.emoji,
        actor: circleAgentReactionActor(reaction),
      })),
    ],
    ({ actor }) => actor,
  );
