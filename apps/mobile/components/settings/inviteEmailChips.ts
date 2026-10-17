import { m } from "@reintersect/copy/messages";

const MAX_INVITE_EMAILS = 50;

const EMAIL_SPLIT_REGEX = /[,;\s]+/;
const EMAIL_SEPARATOR_REGEX = /[,;\s]$/;
const EMAIL_REGEX = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

export type InviteRejection =
  | "invalidEmail"
  | "alreadyAdded"
  | "currentUser"
  | "workspaceMember"
  | "pendingInvite";

export interface InviteChip {
  email: string;
  status: "valid" | "rejected" | "member";
  reason?: InviteRejection;
  memberId?: string;
}

export interface InviteConstraints {
  currentUserEmail: string;
  memberEmails: ReadonlySet<string>;
  pendingInviteEmails: ReadonlySet<string>;
  circleMemberIds?: ReadonlyMap<string, string>;
}

const REJECTION_COPY: Record<InviteRejection, (input: { email: string }) => string> = {
  alreadyAdded: m.mobile_settings_invite_error_already_added,
  currentUser: m.mobile_settings_invite_error_current_user,
  invalidEmail: m.mobile_settings_invite_error_invalid_email,
  pendingInvite: m.mobile_settings_invite_error_pending_invite,
  workspaceMember: m.mobile_settings_invite_error_workspace_member,
};

export const normalizeInviteEmail = (email: string) => email.trim().toLowerCase();

export const endsWithEmailSeparator = (value: string) => EMAIL_SEPARATOR_REGEX.test(value);

export const isInviteEmail = (value: string) => EMAIL_REGEX.test(normalizeInviteEmail(value));

export const inviteEmailTokens = (value: string) =>
  value.split(EMAIL_SPLIT_REGEX).map(normalizeInviteEmail).filter(Boolean);

export const validInviteEmails = (chips: ReadonlyArray<InviteChip>) =>
  chips.filter((chip) => chip.status === "valid").map((chip) => chip.email);

export const circleMemberIdsOf = (chips: ReadonlyArray<InviteChip>) =>
  chips.flatMap((chip) => (chip.status === "member" && chip.memberId ? [chip.memberId] : []));

interface ChipForOptions {
  email: string;
  staged: ReadonlyArray<InviteChip>;
  constraints: InviteConstraints;
}

const chipFor = ({ email, staged, constraints }: ChipForOptions): InviteChip => {
  if (!EMAIL_REGEX.test(email)) return { email, reason: "invalidEmail", status: "rejected" };
  if (validInviteEmails(staged).includes(email))
    return { email, reason: "alreadyAdded", status: "rejected" };
  if (email === constraints.currentUserEmail)
    return { email, reason: "currentUser", status: "rejected" };
  const memberId = constraints.circleMemberIds?.get(email);
  if (memberId) return { email, memberId, status: "member" };
  if (constraints.memberEmails.has(email))
    return { email, reason: "workspaceMember", status: "rejected" };
  if (constraints.pendingInviteEmails.has(email))
    return { email, reason: "pendingInvite", status: "rejected" };
  return { email, status: "valid" };
};

export interface StageInviteTokensOptions {
  chips: ReadonlyArray<InviteChip>;
  tokens: ReadonlyArray<string>;
  constraints: InviteConstraints;
}

export const stageInviteTokens = ({ chips, tokens, constraints }: StageInviteTokensOptions) =>
  tokens.reduce<InviteChip[]>(
    (staged, email) => {
      const chip = chipFor({ constraints, email, staged });
      const duplicate = staged.some(
        (existing) => existing.status === chip.status && existing.email === chip.email,
      );
      if (!duplicate) staged.push(chip);
      return staged;
    },
    [...chips],
  );

export const revalidateInviteChips = (
  chips: ReadonlyArray<InviteChip>,
  constraints: InviteConstraints,
) =>
  stageInviteTokens({
    chips: [],
    constraints,
    tokens: chips.map((chip) => chip.email),
  });

export const exceedsInviteLimit = (chips: ReadonlyArray<InviteChip>, tokenCount: number) =>
  validInviteEmails(chips).length + tokenCount > MAX_INVITE_EMAILS;

export const inviteChipErrors = (chips: ReadonlyArray<InviteChip>, limitReached: boolean) => {
  if (limitReached) return [m.settings_workspace_invite_error_limit({ max: MAX_INVITE_EMAILS })];
  return chips.flatMap(({ email, reason, status }) =>
    status === "rejected" && reason ? [REJECTION_COPY[reason]({ email })] : [],
  );
};
