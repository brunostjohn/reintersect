import type { CallDetail, CallPerson } from "@/components/calls/types";
import { Array, pipe } from "effect";
import { toCallPerson } from "@/components/calls/callPeople";

export type ActivityCallPersonState =
  | "here"
  | "joined"
  | "going"
  | "maybe"
  | "declined"
  | "invited";

export interface ActivityCallPerson {
  readonly person: CallPerson;
  readonly email: boolean;
  readonly state: ActivityCallPersonState;
}

type CallPeopleSource = Pick<CallDetail, "participants" | "invites" | "status">;

type Participant = CallDetail["participants"][number];

const rsvpState = (rsvp: string | null | undefined): ActivityCallPersonState => {
  if (rsvp === "going") return "going";
  if (rsvp === "maybe") return "maybe";

  return rsvp === "declined" ? "declined" : "invited";
};

const participantState = (participant: Participant, ended: boolean) => {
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
        person: toCallPerson(participant),
        email: false,
        state: participantState(participant, status === "ended"),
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
        person: { id: invite.id, memberId: null, name: invite.email },
        email: true,
        state: rsvpState(invite.rsvp),
      }),
    ),
  );
  const everyone = [...members, ...guests];

  return status === "ended" ? Array.filter(everyone, ({ state }) => state === "joined") : everyone;
};
