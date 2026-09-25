import { m } from "@reintersect/copy/messages";
import { normalizeInviteEmail } from "./useInviteMemberSuggestions.svelte";

const EMAIL_SPLIT_REGEX = /[,\s]+/;
const EMAIL_REGEX = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
const MAX_INVITE_EMAILS = 50;

const EMAIL_ERROR_MESSAGES = {
  invalidEmail: m.settings_workspace_invite_error_invalid_email(),
  alreadyAdded: m.settings_workspace_invite_error_already_added(),
  currentUser: m.settings_workspace_invite_error_current_user(),
  workspaceMember: m.settings_workspace_invite_error_workspace_member(),
  pendingInvite: m.settings_workspace_invite_error_pending_invite(),
};

type EmailRejectionReason = keyof typeof EMAIL_ERROR_MESSAGES;

export interface InviteEmailChipState {
  email: string;
  status: "valid" | "rejected" | "member";
}

interface EmailChip extends InviteEmailChipState {
  reason?: EmailRejectionReason;
  memberId?: string;
}

export interface InviteEmailConstraints {
  currentUserEmail: () => string;
  memberEmails: () => Set<string>;
  pendingInviteEmails: () => Set<string>;
  circleMemberId: (email: string) => string | undefined;
}

export const emptyInviteEmailConstraints: InviteEmailConstraints = {
  currentUserEmail: () => "",
  memberEmails: () => new Set(),
  pendingInviteEmails: () => new Set(),
  circleMemberId: () => undefined,
};

const validEmailsFrom = (chips: EmailChip[]) =>
  chips.filter((chip) => chip.status === "valid").map((chip) => chip.email);

const circleMemberIdsFrom = (chips: EmailChip[]) =>
  chips.flatMap((chip) => (chip.status === "member" && chip.memberId ? [chip.memberId] : []));

const inviteEmailTokens = (value: string) =>
  value.split(EMAIL_SPLIT_REGEX).map(normalizeInviteEmail).filter(Boolean);

export class InviteEmailChipsStore {
  #chips = $state<EmailChip[]>([]);
  #limitError = $state(false);
  #selectedChip = $state<EmailChip | undefined>();
  #constraints;

  #validEmails = $derived(validEmailsFrom(this.#chips));
  #circleMemberIds = $derived(circleMemberIdsFrom(this.#chips));
  #rejectedChip = $derived(this.#chips.find((chip) => chip.status === "rejected"));
  #hasRejectedEmail = $derived(!!this.#rejectedChip);
  #error = $derived.by(() => {
    if (this.#limitError) {
      return m.settings_workspace_invite_error_limit({ max: MAX_INVITE_EMAILS });
    }
    return this.#rejectedChip?.reason ? EMAIL_ERROR_MESSAGES[this.#rejectedChip.reason] : undefined;
  });

  constructor(constraints: InviteEmailConstraints) {
    this.#constraints = constraints;
  }

  #chipFor(email: string, stagedEmails: string[]): EmailChip {
    if (!EMAIL_REGEX.test(email)) return { email, reason: "invalidEmail", status: "rejected" };
    if (stagedEmails.includes(email)) return { email, reason: "alreadyAdded", status: "rejected" };
    if (email === this.#constraints.currentUserEmail())
      return { email, reason: "currentUser", status: "rejected" };

    const memberId = this.#constraints.circleMemberId(email);
    if (memberId) return { email, memberId, status: "member" };

    if (this.#constraints.memberEmails().has(email))
      return { email, reason: "workspaceMember", status: "rejected" };
    if (this.#constraints.pendingInviteEmails().has(email))
      return { email, reason: "pendingInvite", status: "rejected" };

    return { email, status: "valid" };
  }

  #appendToken(token: string, nextChips: EmailChip[]) {
    const email = token;
    if (!email) return;

    const chip = this.#chipFor(email, validEmailsFrom(nextChips));
    const isDuplicate = nextChips.some(
      (existing) => existing.status === chip.status && existing.email === email,
    );
    if (isDuplicate) return;

    nextChips.push(chip);
  }

  #revalidate(chips: EmailChip[]) {
    const nextChips: EmailChip[] = [];

    for (const chip of chips) {
      this.#appendToken(chip.email, nextChips);
    }

    return nextChips;
  }

  stageTokens = (value: string) => {
    const tokens = inviteEmailTokens(value);
    if (tokens.length === 0) return false;

    const nextChips = [...this.#chips];

    if (this.#validEmails.length + tokens.length > MAX_INVITE_EMAILS) {
      this.#limitError = true;
      this.#selectedChip = undefined;
      return false;
    }

    this.#limitError = false;

    for (const token of tokens) {
      this.#appendToken(token, nextChips);
    }

    this.#chips = nextChips;
    this.#selectedChip = undefined;
    return true;
  };

  clearInteractionState = () => {
    this.#selectedChip = undefined;
    this.#limitError = false;
  };

  selectLastChip = () => {
    this.#selectedChip = this.#chips.at(-1);
  };

  removeChip = (chip: InviteEmailChipState) => {
    this.#selectedChip = undefined;

    const remainingChips = this.#chips.filter(
      (emailChip) => emailChip.email !== chip.email || emailChip.status !== chip.status,
    );
    this.#chips = this.#revalidate(remainingChips);
    this.#limitError = false;
  };

  clear = () => {
    this.#chips = [];
    this.#selectedChip = undefined;
    this.#limitError = false;
  };

  prepareSubmit = (value: string) => {
    const existingEmails = new Set(this.#validEmails);
    const tokens = inviteEmailTokens(value).filter((email) => !existingEmails.has(email));
    const staged = tokens.length > 0 ? this.stageTokens(tokens.join(",")) : value.trim().length > 0;

    const nextChips = this.#revalidate(this.#chips);
    const emailsToInvite = validEmailsFrom(nextChips);
    const hasCircleMembers = circleMemberIdsFrom(nextChips).length > 0;

    this.#chips = nextChips;
    if (
      this.#limitError ||
      (emailsToInvite.length === 0 && !hasCircleMembers) ||
      nextChips.some((chip) => chip.status === "rejected")
    ) {
      return { emailsToInvite: undefined, staged };
    }

    return { emailsToInvite, staged };
  };

  setFailedEmails = (emails: string[]) => {
    this.#chips = emails.map((email) => ({ email, status: "valid" }));
    this.#selectedChip = undefined;
    this.#limitError = false;
  };

  get chips() {
    return this.#chips;
  }

  get selectedChip() {
    return this.#selectedChip;
  }

  get circleMemberIds(): readonly string[] {
    return this.#circleMemberIds;
  }

  get hasCircleMembers() {
    return this.#circleMemberIds.length > 0;
  }

  get error() {
    return this.#error;
  }

  get hasFieldError() {
    return this.#limitError || this.#hasRejectedEmail;
  }

  get hasRejectedEmail() {
    return this.#hasRejectedEmail;
  }

  canSubmit = (input: string) => {
    const inputEmail = normalizeInviteEmail(input);
    return (
      !this.#limitError &&
      (this.#validEmails.length > 0 ||
        this.#circleMemberIds.length > 0 ||
        EMAIL_REGEX.test(inputEmail))
    );
  };
}

export const useInviteEmailChips = (constraints: InviteEmailConstraints) =>
  new InviteEmailChipsStore(constraints);
