import type {
  CallRecord,
  CallRecordParticipant,
  CallRsvpResponse,
} from "$lib/components/calls/callRecord";
import type { CallPerson } from "./types";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { Array, Option } from "effect";
import { joinedParticipants } from "$lib/components/calls/callCardState";
import { formatCallLength, formatPeople } from "$lib/components/calls/callFormat";

export const participantName = (participant: CallRecordParticipant) =>
  participant.member
    ? userDisplayName(participant.member.user)
    : (participant.guestName ?? m.calls_recap_guest_fallback_name());

export const toCallPerson = (participant: CallRecordParticipant): CallPerson => ({
  id: participant.id,
  memberId: participant.memberId,
  name: participantName(participant),
  image: participant.member?.user?.image ?? null,
  imageTransformedAt: participant.member?.user?.imageTransformedAt ?? null,
});

interface CallFactsInput {
  readonly durationSeconds: number | null;
  readonly participants: Parameters<typeof joinedParticipants>[0];
}

export const callFacts = (call: CallFactsInput) =>
  `${formatCallLength(call.durationSeconds ?? 0)} · ${formatPeople(joinedParticipants(call.participants).length)}`;

export type CallRsvpGroupKey = CallRsvpResponse | "pending";

export interface CallRsvpGroup {
  readonly key: CallRsvpGroupKey;
  readonly label: string;
  readonly people: readonly CallPerson[];
}

export interface CallRsvpInput {
  readonly participants: readonly CallRecordParticipant[];
  readonly invites: readonly CallRecord["invites"][number][];
}

export const CALL_RSVP_LABELS = {
  going: m.calls_recap_rsvp_going(),
  maybe: m.calls_recap_rsvp_maybe(),
  declined: m.calls_recap_rsvp_declined(),
  pending: m.calls_recap_rsvp_pending(),
} satisfies Record<CallRsvpGroupKey, string>;

const GROUP_ORDER: readonly CallRsvpGroupKey[] = ["going", "maybe", "declined", "pending"];

interface RsvpEntry {
  readonly key: CallRsvpGroupKey;
  readonly person: CallPerson;
}

const groupKeyOf = (rsvp: string | null): CallRsvpGroupKey =>
  rsvp === "going" || rsvp === "maybe" || rsvp === "declined" ? rsvp : "pending";

export const invitedMembers = ({ participants }: Pick<CallRsvpInput, "participants">) =>
  Array.filter(
    participants,
    ({ kind, invitedAt, memberId }) => kind === "member" && invitedAt !== null && memberId !== null,
  );

export const groupCallRsvps = ({ participants, invites }: CallRsvpInput): CallRsvpGroup[] => {
  const entries: readonly RsvpEntry[] = [
    ...Array.map(
      invitedMembers({ participants }),
      (participant): RsvpEntry => ({
        key: groupKeyOf(participant.rsvp),
        person: toCallPerson(participant),
      }),
    ),
    ...Array.map(
      Array.filter(invites, ({ cancelledAt }) => cancelledAt === null),
      (invite): RsvpEntry => ({
        key: groupKeyOf(invite.rsvp),
        person: {
          id: invite.id,
          memberId: null,
          name: invite.email,
          image: null,
          imageTransformedAt: null,
        },
      }),
    ),
  ];

  return Array.filterMap(GROUP_ORDER, (key) => {
    const people = Array.filterMap(entries, (entry) =>
      entry.key === key ? Option.some(entry.person) : Option.none(),
    );

    return people.length === 0
      ? Option.none()
      : Option.some({ key, label: CALL_RSVP_LABELS[key], people });
  });
};

type RecapDeletedInput = Pick<
  CallRecord,
  "recapDeletedById" | "createdById" | "createdBy" | "participants"
>;

export interface RecapDeletedLabelOptions {
  readonly call: RecapDeletedInput;
  readonly viewerMemberId?: string;
  readonly deleterName?: string;
}

export const recapDeletedLabel = ({
  call,
  viewerMemberId,
  deleterName,
}: RecapDeletedLabelOptions) => {
  const deleterId = call.recapDeletedById;

  if (deleterId === null) return m.calls_recap_card_recap_deleted();
  if (deleterId === viewerMemberId) return m.calls_recap_card_recap_deleted_by_you();

  const user =
    deleterId === call.createdById
      ? call.createdBy?.user
      : call.participants.find(({ memberId }) => memberId === deleterId)?.member?.user;
  const name = user ? user.firstName || userDisplayName(user) : deleterName;

  return name ? m.calls_recap_card_recap_deleted_by({ name }) : m.calls_recap_card_recap_deleted();
};

export const viewerInvitation = (
  { participants }: Pick<CallRsvpInput, "participants">,
  memberId: string,
) => invitedMembers({ participants }).find((participant) => participant.memberId === memberId);
