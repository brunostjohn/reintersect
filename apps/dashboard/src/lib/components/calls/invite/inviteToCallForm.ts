import type { CallRecord } from "$lib/components/calls/callRecord";
import type { InviteEmailChipsStore } from "$lib/components/ui/settings/parts/organisation/membersTable/useInviteEmailChips.svelte";
import { m } from "@reintersect/copy/messages";
import { CALL_INVITEES_MAX } from "@reintersect/zero/mutations";
import { Array, Option } from "effect";

export type InviteSelectionState = "empty" | "too_many" | "ready";

export interface InviteSelection {
  memberCount: number;
  emailCount: number;
}

export interface InviteToCallArgsOptions {
  callId: string;
  memberIds: readonly string[];
  emails: readonly string[];
  createId: () => string;
}

interface RejectedEmailsInput {
  count: number;
  emails: string;
}

const REJECTION_ORDER = ["invalidEmail", "pendingInvite", "alreadyAdded"] as const;

type RejectionReason = (typeof REJECTION_ORDER)[number];

export const INVITE_TOO_MANY_ERROR = m.calls_invite_error_too_many({ max: CALL_INVITEES_MAX });

const EMAIL_LIST = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

const REJECTION_ERRORS: Record<RejectionReason, (input: RejectedEmailsInput) => string> = {
  invalidEmail: m.calls_invite_error_invalid_email,
  pendingInvite: m.calls_invite_error_already_invited,
  alreadyAdded: m.calls_invite_error_added_twice,
};

export const callMemberIds = (call: CallRecord) =>
  new Set(call.participants.flatMap(({ memberId }) => (memberId === null ? [] : [memberId])));

export const callInviteEmails = (call: CallRecord) =>
  new Set(call.invites.map(({ email }) => email.toLowerCase()));

export const inviteSelectionState = ({ memberCount, emailCount }: InviteSelection) => {
  if (memberCount + emailCount === 0) return "empty";
  if (memberCount > CALL_INVITEES_MAX || emailCount > CALL_INVITEES_MAX) return "too_many";

  return "ready";
};

export const rejectedEmailErrors = (chips: InviteEmailChipsStore["chips"]) =>
  Array.filterMap(REJECTION_ORDER, (reason) => {
    const emails = chips
      .filter((chip) => chip.status === "rejected" && chip.reason === reason)
      .map(({ email }) => email);

    return emails.length === 0
      ? Option.none()
      : Option.some(
          REJECTION_ERRORS[reason]({ count: emails.length, emails: EMAIL_LIST.format(emails) }),
        );
  });

export const inviteToCallArgs = ({
  callId,
  memberIds,
  emails,
  createId,
}: InviteToCallArgsOptions) => ({
  callId,
  members: memberIds.map((memberId) => ({ participantId: createId(), memberId })),
  emails: emails.map((email) => ({ inviteId: createId(), email })),
});
