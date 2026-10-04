import type { ChatImportPersonRow } from "$lib/components/chatImport/types";
import { m } from "@reintersect/copy/messages";

export type PersonStatus = "alreadyHere" | "hasAccount" | "willInvite" | "noEmail";

export type PersonOutcome = "alreadyHere" | "invited" | "inviteFailed" | "notInvited" | "noEmail";

export interface PersonStatusInput {
  readonly matchedMemberId: string | null;
  readonly matchedUserId: string | null;
  readonly contact?: { readonly email: string | null } | undefined;
}

export interface PersonOutcomeInput extends PersonStatusInput {
  readonly inviteStatus: ChatImportPersonRow["inviteStatus"];
}

type MembershipFacts = Pick<ChatImportPersonRow, "matchedMemberId" | "inviteStatus">;

export const PERSON_STATUS_LABELS: Record<PersonStatus, string> = {
  alreadyHere: m.chat_import_person_status_already_here(),
  hasAccount: m.chat_import_person_status_has_account(),
  willInvite: m.chat_import_person_status_will_invite(),
  noEmail: m.chat_import_person_status_no_email(),
};

export const NOT_INVITED_LABEL = m.chat_import_person_status_not_invited();

export const PERSON_OUTCOME_LABELS: Record<PersonOutcome, string> = {
  alreadyHere: m.chat_import_person_status_already_here(),
  invited: m.chat_import_person_status_invited(),
  inviteFailed: m.chat_import_person_status_invite_failed(),
  notInvited: NOT_INVITED_LABEL,
  noEmail: m.chat_import_person_status_no_email(),
};

export const personEmail = (person: PersonStatusInput) => person.contact?.email?.trim() ?? "";

export const isAlreadyHere = ({ matchedMemberId, inviteStatus }: MembershipFacts) =>
  matchedMemberId !== null || inviteStatus === "alreadyMember" || inviteStatus === "joined";

export const personStatus = (person: PersonStatusInput): PersonStatus => {
  if (person.matchedMemberId) return "alreadyHere";
  if (personEmail(person).length === 0) return "noEmail";
  if (person.matchedUserId) return "hasAccount";

  return "willInvite";
};

export const isInvitable = (status: PersonStatus) =>
  status === "willInvite" || status === "hasAccount";

export const personOutcome = (person: PersonOutcomeInput): PersonOutcome => {
  if (person.matchedMemberId || person.inviteStatus === "alreadyMember") return "alreadyHere";
  if (person.inviteStatus === "invited") return "invited";
  if (person.inviteStatus === "failed") return "inviteFailed";
  if (personEmail(person).length === 0) return "noEmail";

  return "notInvited";
};
