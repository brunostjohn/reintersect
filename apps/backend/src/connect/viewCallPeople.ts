import type { ConnectCallMirrorPerson } from "@reintersect/database";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewCallPerson } from "@reintersect/effect/schema";
import type { ViewContext } from "./viewContext";
import {
  type CallSummaryHandles,
  resolveSummaryHandles,
  voiceDisplayNumbers,
} from "@reintersect/calls";
import { ACTOR_IDENTITY_SELECT, type ActorIdentityRow } from "@reintersect/database";
import { displayNameForParticipant } from "@reintersect/effect/calls";
import { Array, HashMap, Match, Option, Order, pipe, String } from "effect";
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
    memberId: true,
    personId: true,
    deviceParticipantId: true,
    voiceIndex: true,
    person: { select: { name: true, memberId: true } },
    member: { select: { actor: { select: ACTOR_IDENTITY_SELECT } } },
    actor: { select: ACTOR_IDENTITY_SELECT },
  },
} satisfies Prisma.Call$participantsArgs;

type HostParticipant = Prisma.CallParticipantGetPayload<{
  select: (typeof VIEW_CALL_PARTICIPANTS)["select"];
}>;

const voicesLast = Order.mapInput(
  Order.boolean,
  (participant: HostParticipant) => participant.kind === "voice",
);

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
  readonly voiceNumber: number | null;
  readonly context: ViewContext;
}

const hostPerson = ({ participant, handle, voiceNumber, context }: HostPersonOptions) => {
  const fields = {
    present: participant.present,
    joined: participant.firstJoinedAt !== null,
    invited: participant.invitedAt !== null,
    rsvp: participant.rsvp,
    handle,
  } satisfies PersonFields;
  const guest = (name: string): ConnectViewCallPerson => ({
    kind: "guest",
    key: `guest:${participant.id}`,
    ...fields,
    invited: false,
    rsvp: null,
    name,
  });
  const actorPerson = Option.map(
    Option.fromNullable(participant.member?.actor ?? participant.actor),
    (actor): ConnectViewCallPerson => ({
      kind: "actor",
      key: actor.id,
      ...fields,
      actor: toViewAuthor({ author: actor, context }),
    }),
  );

  return Match.value(participant.kind).pipe(
    Match.when("guest", () =>
      pipe(
        nonEmptyName(participant.guestName),
        Option.filter(() => fields.joined),
        Option.map(guest),
      ),
    ),
    Match.when("voice", () =>
      Option.orElse(actorPerson, () =>
        Option.map(Option.fromNullable(handle), () =>
          guest(
            displayNameForParticipant({
              kind: "voice",
              guestName: null,
              member: null,
              person: participant.person,
              voiceIndex: participant.voiceIndex,
              voiceNumber,
            }),
          ),
        ),
      ),
    ),
    Match.orElse(() => actorPerson),
  );
};

export interface HostCallPeopleOptions {
  readonly participants: ReadonlyArray<HostParticipant>;
  readonly summaryReady: boolean;
  readonly storedHandles: CallSummaryHandles | undefined;
  readonly speakerIds: ReadonlyArray<string>;
  readonly context: ViewContext;
}

export const hostCallPeople = ({
  participants,
  summaryReady,
  storedHandles,
  speakerIds,
  context,
}: HostCallPeopleOptions) => {
  const handles = Option.map(
    Option.liftPredicate(participants, () => summaryReady),
    (summarized) =>
      resolveSummaryHandles({
        participants: Array.map(summarized, (participant) => ({
          ...participant,
          personMemberId: participant.person?.memberId ?? null,
        })),
        speakerIds: new Set(speakerIds),
        stored: storedHandles,
      }),
  );
  const voiceNumbers = voiceDisplayNumbers(participants);

  return pipe(
    participants,
    Array.sort(voicesLast),
    Array.filterMap((participant) =>
      hostPerson({
        participant,
        handle: Option.getOrNull(
          Option.flatMap(handles, (byParticipant) =>
            Option.fromNullable(byParticipant.get(participant.id)),
          ),
        ),
        voiceNumber: voiceNumbers.get(participant.id) ?? null,
        context,
      }),
    ),
    Array.dedupeWith(
      (left, right) =>
        left.key === right.key || (left.handle !== null && left.handle === right.handle),
    ),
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
