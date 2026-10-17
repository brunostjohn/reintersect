import type { ActorIdentitySource } from "@reintersect/effect/clientUtils";
import type { ExternalAuthor } from "@/components/connect/externalAuthor";
import { m } from "@reintersect/copy/messages";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/database/circleAgent";
import { decodeTextAnchor, textAnchorKey } from "@reintersect/tiptap/isomorphic";
import { Array, Either, Option } from "effect";
import { externalAuthor } from "@/components/connect/externalAuthor";

export interface ReactionActor {
  id: string;
  userId?: string;
  memberId?: string;
  actorId?: string;
  firstName?: string | null;
  lastName?: string | null;
  external?: ExternalAuthor;
  anchorKeys: readonly string[];
  hasWholeReaction: boolean;
}

export interface ReactionGroup {
  emoji: string;
  actors: ReactionActor[];
}

interface ReactedMember {
  id: string;
  user?: {
    id: string;
    firstName?: string | null;
    lastName?: string | null;
  };
}

export interface TeamReactionActorSource {
  id: string;
  emoji: string;
  anchor?: unknown;
  actorId?: string | null;
  actor?: ActorIdentitySource | null;
  createdByTeamMember?: {
    member?: ReactedMember;
  };
}

export interface MemberReactionActorSource {
  id: string;
  emoji: string;
  anchor?: unknown;
  member?: ReactedMember;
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

const reactionActor = ({ id, anchor, member }: ReactionActorOptions): ReactionActor => ({
  id,
  userId: member?.user?.id,
  memberId: member?.id,
  firstName: member?.user?.firstName,
  lastName: member?.user?.lastName,
  ...reactionTarget(anchor),
});

const reactionActorIdentity = (actor: ReactionActor) =>
  actor.memberId ?? actor.userId ?? actor.actorId ?? actor.id;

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

const circleAgentReactionActor = ({ id, anchor }: TeamReactionActorSource): ReactionActor => ({
  id,
  actorId: CIRCLE_AGENT_ACTOR_ID,
  firstName: m.common_labels_reintersect(),
  lastName: null,
  ...reactionTarget(anchor),
});

const externalReactionActor = (
  { id, anchor }: TeamReactionActorSource,
  external: ExternalAuthor,
): ReactionActor => ({
  id,
  actorId: external.id,
  firstName: external.name,
  lastName: null,
  external,
  ...reactionTarget(anchor),
});

export const teamReactionActor = (reaction: TeamReactionActorSource): ReactionActor =>
  Option.match(externalAuthor(reaction.actor), {
    onSome: (external) => externalReactionActor(reaction, external),
    onNone: () =>
      reaction.actorId === CIRCLE_AGENT_ACTOR_ID
        ? circleAgentReactionActor(reaction)
        : reactionActor({
            id: reaction.id,
            anchor: reaction.anchor,
            member: reaction.createdByTeamMember?.member,
          }),
  });

export const memberReactionActor = (reaction: MemberReactionActorSource): ReactionActor =>
  reactionActor({ id: reaction.id, anchor: reaction.anchor, member: reaction.member });
