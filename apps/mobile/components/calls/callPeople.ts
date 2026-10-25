import type { VoiceNumberParticipant } from "@reintersect/calls";
import type {
  CallPerson,
  CallRecord,
  CallRecordParticipant,
  CallRsvpGroup,
  CallRsvpGroupKey,
} from "@/components/calls/types";
import { voiceDisplayNumbers } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { Array, Option } from "effect";
import { joinedParticipants } from "@/components/calls/callCardState";
import { formatCallLength, formatPeople } from "@/components/calls/callFormat";

const NO_VOICE_NUMBERS: ReadonlyMap<string, number> = new Map();

type NamedParticipant = Pick<CallRecordParticipant, "id" | "kind" | "guestName" | "member"> &
  Partial<Pick<CallRecordParticipant, "actor" | "voiceIndex">> & {
    readonly person?: { readonly name: string } | null;
  };

type PersonParticipant = NamedParticipant &
  Pick<CallRecordParticipant, "id" | "memberId" | "identity">;

const externalName = ({ guestName, actor }: NamedParticipant) => {
  const name = guestName ?? actor?.displayName ?? m.calls_recap_guest_fallback_name();
  const workspace = actor?.externalWorkspaceName;

  return workspace ? m.connect_calls_person_workspace({ name, workspace }) : name;
};

export const participantName = (participant: NamedParticipant, voiceNumbers = NO_VOICE_NUMBERS) => {
  if (participant.member) return userDisplayName(participant.member.user);
  if (participant.kind === "external") return externalName(participant);
  if (participant.kind === "voice")
    return (
      participant.person?.name ??
      m.calls_room_voice_label({
        number: voiceNumbers.get(participant.id) ?? (participant.voiceIndex ?? 0) + 1,
      })
    );

  return participant.guestName ?? m.calls_recap_guest_fallback_name();
};

export const toCallPerson = (
  participant: PersonParticipant,
  voiceNumbers = NO_VOICE_NUMBERS,
): CallPerson => ({
  id: participant.id,
  memberId: participant.memberId,
  name: participantName(participant, voiceNumbers),
  user: participant.member?.user,
  kind: participant.kind,
  identity: participant.identity,
});

export const toCallPeople = (
  participants: readonly PersonParticipant[],
  everyone: readonly VoiceNumberParticipant[],
) => {
  const voiceNumbers = voiceDisplayNumbers(everyone);

  return Array.map(participants, (participant) => toCallPerson(participant, voiceNumbers));
};

export const callTitle = (title: string | null, fallback: string) => title?.trim() || fallback;

interface CallFactsInput {
  durationSeconds: number | null;
  participants: Parameters<typeof joinedParticipants>[0];
}

export const callFacts = (call: CallFactsInput) =>
  `${formatCallLength(call.durationSeconds ?? 0)} · ${formatPeople(joinedParticipants(call.participants).length)}`;

export const CALL_RSVP_LABELS = {
  going: m.calls_recap_rsvp_going(),
  maybe: m.calls_recap_rsvp_maybe(),
  declined: m.calls_recap_rsvp_declined(),
  pending: m.calls_recap_rsvp_pending(),
} satisfies Record<CallRsvpGroupKey, string>;

const GROUP_ORDER: readonly CallRsvpGroupKey[] = ["going", "maybe", "declined", "pending"];

interface RsvpEntry {
  key: CallRsvpGroupKey;
  person: CallPerson;
}

const groupKeyOf = (rsvp: string | null): CallRsvpGroupKey =>
  rsvp === "going" || rsvp === "maybe" || rsvp === "declined" ? rsvp : "pending";

type RsvpInput = Pick<CallRecord, "participants" | "invites">;

export const invitedMembers = ({ participants }: Pick<RsvpInput, "participants">) =>
  Array.filter(
    participants,
    ({ kind, invitedAt, memberId }) => kind === "member" && invitedAt !== null && memberId !== null,
  );

export const groupCallRsvps = ({ participants, invites }: RsvpInput): CallRsvpGroup[] => {
  const entries: readonly RsvpEntry[] = [
    ...Array.map(invitedMembers({ participants }), (participant) => ({
      key: groupKeyOf(participant.rsvp),
      person: toCallPerson(participant),
    })),
    ...Array.map(
      Array.filter(invites, ({ cancelledAt }) => cancelledAt === null),
      (invite) => ({
        key: groupKeyOf(invite.rsvp),
        person: { id: invite.id, memberId: null, name: invite.email },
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

export const viewerInvitation = (
  { participants }: Pick<RsvpInput, "participants">,
  memberId: string,
) => invitedMembers({ participants }).find((participant) => participant.memberId === memberId);

export interface RecapDeletedLabelOptions {
  call: Pick<CallRecord, "recapDeletedById" | "createdById" | "createdBy" | "participants">;
  viewerMemberId: string;
}

export const recapDeletedLabel = ({ call, viewerMemberId }: RecapDeletedLabelOptions) => {
  const deleterId = call.recapDeletedById;

  if (deleterId === null) return m.calls_recap_card_recap_deleted();
  if (deleterId === viewerMemberId) return m.calls_recap_card_recap_deleted_by_you();

  const user =
    deleterId === call.createdById
      ? call.createdBy?.user
      : call.participants.find(({ memberId }) => memberId === deleterId)?.member?.user;
  const name = user ? user.firstName || userDisplayName(user) : undefined;

  return name ? m.calls_recap_card_recap_deleted_by({ name }) : m.calls_recap_card_recap_deleted();
};
