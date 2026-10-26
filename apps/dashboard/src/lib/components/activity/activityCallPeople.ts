import type { CallRecord } from "$lib/components/calls/callRecord";
import { Array, pipe } from "effect";
import { toCallPerson } from "$lib/components/calls/block/callPeople";

export type ActivityCallPersonState =
  | "here"
  | "joined"
  | "going"
  | "maybe"
  | "declined"
  | "invited";

export interface ActivityCallPerson {
  readonly id: string;
  readonly memberId: string | null;
  readonly name: string;
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
  readonly email: boolean;
  readonly state: ActivityCallPersonState;
  readonly rsvpAt: number | null;
}

type CallPeopleSource = Pick<CallRecord, "participants" | "invites" | "status">;

const rsvpState = (rsvp: string | null | undefined): ActivityCallPersonState => {
  if (rsvp === "going") return "going";
  if (rsvp === "maybe") return "maybe";

  return rsvp === "declined" ? "declined" : "invited";
};

const participantState = (participant: CallRecord["participants"][number], ended: boolean) => {
  if (participant.present && !ended) return "here";
  if (participant.present) return "joined";
  if (participant.firstJoinedAt !== null) return "joined";

  return rsvpState(participant.rsvp);
};

export const activityCallPeople = ({ participants, invites, status }: CallPeopleSource) => {
  const members = pipe(
    participants,
    Array.filter(({ kind }) => kind !== "agent"),
    Array.map(
      (participant): ActivityCallPerson => ({
        ...toCallPerson(participant),
        email: false,
        state: participantState(participant, status === "ended"),
        rsvpAt: participant.rsvpAt ?? null,
      }),
    ),
  );
  const guests = pipe(
    invites,
    Array.filter(
      ({ cancelledAt, participantId }) => cancelledAt === null && participantId === null,
    ),
    Array.map(
      (invite): ActivityCallPerson => ({
        id: invite.id,
        memberId: null,
        name: invite.email,
        image: null,
        imageTransformedAt: null,
        email: true,
        state: rsvpState(invite.rsvp),
        rsvpAt: invite.rsvpAt ?? null,
      }),
    ),
  );
  const everyone = [...members, ...guests];

  return status === "ended" ? Array.filter(everyone, ({ state }) => state === "joined") : everyone;
};
