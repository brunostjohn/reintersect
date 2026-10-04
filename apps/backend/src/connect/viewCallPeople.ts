import type { ConnectCallMirrorPerson } from "@reintersect/database";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewCallPerson } from "@reintersect/effect/schema";
import type { ViewContext } from "./viewContext";
import { ACTOR_IDENTITY_SELECT, type ActorIdentityRow } from "@reintersect/database";
import { summaryHandlesByParticipant } from "@reintersect/effect/calls";
import { Array, HashMap, Option, pipe, String } from "effect";
import { toViewAuthor } from "./viewSummary";

export const VIEW_CALL_PARTICIPANTS = {
  where: { kind: { not: "agent" } },
  orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  select: {
    id: true,
    kind: true,
    present: true,
    firstJoinedAt: true,
    invitedAt: true,
    rsvp: true,
    createdAt: true,
    guestName: true,
    member: { select: { actor: { select: ACTOR_IDENTITY_SELECT } } },
    actor: { select: ACTOR_IDENTITY_SELECT },
  },
} satisfies Prisma.Call$participantsArgs;

type HostParticipant = Prisma.CallParticipantGetPayload<{
  select: (typeof VIEW_CALL_PARTICIPANTS)["select"];
}>;

const nonEmptyName = (name: string | null) =>
  pipe(Option.fromNullable(name), Option.map(String.trim), Option.filter(String.isNonEmpty));

interface PersonFields {
  readonly present: boolean;
  readonly joined: boolean;
  readonly invited: boolean;
  readonly rsvp: ConnectViewCallPerson["rsvp"];
  readonly handle: string | null;
}

interface HostPersonOptions {
  readonly participant: HostParticipant;
  readonly handle: string | null;
  readonly context: ViewContext;
}

const hostPerson = ({ participant, handle, context }: HostPersonOptions) => {
  const fields = {
    present: participant.present,
    joined: participant.firstJoinedAt !== null,
    invited: participant.invitedAt !== null,
    rsvp: participant.rsvp,
    handle,
  } satisfies PersonFields;

  return participant.kind === "guest"
    ? pipe(
        nonEmptyName(participant.guestName),
        Option.filter(() => fields.joined),
        Option.map(
          (name): ConnectViewCallPerson => ({
            kind: "guest",
            key: `guest:${participant.id}`,
            ...fields,
            invited: false,
            rsvp: null,
            name,
          }),
        ),
      )
    : Option.map(
        Option.fromNullable(participant.member?.actor ?? participant.actor),
        (actor): ConnectViewCallPerson => ({
          kind: "actor",
          key: actor.id,
          ...fields,
          actor: toViewAuthor({ author: actor, context }),
        }),
      );
};

export interface HostCallPeopleOptions {
  readonly participants: ReadonlyArray<HostParticipant>;
  readonly summaryReady: boolean;
  readonly speakerIds: ReadonlyArray<string>;
  readonly context: ViewContext;
}

export const hostCallPeople = ({
  participants,
  summaryReady,
  speakerIds,
  context,
}: HostCallPeopleOptions) => {
  const handles = Option.map(
    Option.liftPredicate(participants, () => summaryReady),
    (summarized) =>
      summaryHandlesByParticipant({
        participants: Array.map(summarized, ({ id, kind, firstJoinedAt, createdAt }) => ({
          id,
          kind: kind === "member" ? ("member" as const) : ("guest" as const),
          firstJoinedAt,
          createdAt,
        })),
        speakerIds: new Set(speakerIds),
      }),
  );

  return Array.filterMap(participants, (participant) =>
    hostPerson({
      participant,
      handle: Option.getOrNull(
        Option.flatMap(handles, (byParticipant) =>
          Option.fromNullable(byParticipant.get(participant.id)),
        ),
      ),
      context,
    }),
  );
};

export interface MirrorCallPersonOptions {
  readonly person: ConnectCallMirrorPerson;
  readonly actors: HashMap.HashMap<string, ActorIdentityRow>;
  readonly context: ViewContext;
}

export const mirrorCallPerson = ({ person, actors, context }: MirrorCallPersonOptions) => {
  const { key, present, joined, invited, rsvp, handle, name } = person;
  const fields = { key, present, joined, invited, rsvp, handle };

  return pipe(
    Option.fromNullable(person.actorId),
    Option.filter(() => person.kind !== "guest"),
    Option.flatMap((actorId) => HashMap.get(actors, actorId)),
    Option.match({
      onNone: (): ConnectViewCallPerson => ({ kind: "guest", ...fields, name }),
      onSome: (actor): ConnectViewCallPerson => ({
        kind: "actor",
        ...fields,
        actor: toViewAuthor({ author: actor, context }),
      }),
    }),
  );
};
