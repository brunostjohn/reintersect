import { normalizeInviteEmail } from "./useInviteMemberSuggestions.svelte";

const EMAIL_SPLIT_REGEX = /[,\s]+/;
const EMAIL_REGEX = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
const MAX_INVITE_EMAILS = 50;

const EMAIL_ERROR_MESSAGES = {
  invalidEmail: "Please provide a valid email address",
  alreadyAdded: "This email has already been added",
  currentUser: "You cannot invite yourself",
  workspaceMember: "This person is already in this workspace",
  pendingInvite: "This person already has a pending invite",
};

type EmailRejectionReason = keyof typeof EMAIL_ERROR_MESSAGES;

export interface InviteEmailChipState {
  email: string;
  status: "valid" | "rejected";
}

interface EmailChip extends InviteEmailChipState {
  reason?: EmailRejectionReason;
}

export interface InviteEmailConstraints {
  currentUserEmail: () => string;
  memberEmails: () => Set<string>;
  pendingInviteEmails: () => Set<string>;
}

export const emptyInviteEmailConstraints: InviteEmailConstraints = {
  currentUserEmail: () => "",
  memberEmails: () => new Set(),
  pendingInviteEmails: () => new Set(),
};

const validEmailsFrom = (chips: EmailChip[]) =>
  chips.filter((chip) => chip.status === "valid").map((chip) => chip.email);

const inviteEmailTokens = (value: string) =>
  value.split(EMAIL_SPLIT_REGEX).map(normalizeInviteEmail).filter(Boolean);

export class InviteEmailChipsStore {
  #chips = $state<EmailChip[]>([]);
  #limitError = $state(false);
  #selectedChip = $state<EmailChip | undefined>();
  #constraints;

  #validEmails = $derived(validEmailsFrom(this.#chips));
  #rejectedChip = $derived(this.#chips.find((chip) => chip.status === "rejected"));
  #hasRejectedEmail = $derived(!!this.#rejectedChip);
  #error = $derived.by(() => {
    if (this.#limitError) return `You can invite up to ${MAX_INVITE_EMAILS} people at once`;
    return this.#rejectedChip?.reason ? EMAIL_ERROR_MESSAGES[this.#rejectedChip.reason] : undefined;
  });

  constructor(constraints: InviteEmailConstraints) {
    this.#constraints = constraints;
  }

  #rejectionReason(email: string, stagedEmails: string[], isValidEmail = EMAIL_REGEX.test(email)) {
    if (!isValidEmail) return "invalidEmail";
    if (stagedEmails.includes(email)) return "alreadyAdded";
    if (email === this.#constraints.currentUserEmail()) return "currentUser";
    if (this.#constraints.memberEmails().has(email)) return "workspaceMember";
    if (this.#constraints.pendingInviteEmails().has(email)) return "pendingInvite";
    return undefined;
  }

  #appendToken(token: string, nextChips: EmailChip[]) {
    const email = token;
    if (!email) return;

    const reason = this.#rejectionReason(
      email,
      validEmailsFrom(nextChips),
      EMAIL_REGEX.test(email),
    );
    if (reason) {
      if (!nextChips.some((chip) => chip.status === "rejected" && chip.email === email)) {
        nextChips.push({ email, reason, status: "rejected" });
      }
      return;
    }

    nextChips.push({ email, status: "valid" });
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

    this.#chips = nextChips;
    if (
      this.#limitError ||
      emailsToInvite.length === 0 ||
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
    return !this.#limitError && (this.#validEmails.length > 0 || EMAIL_REGEX.test(inputEmail));
  };
}

export const useInviteEmailChips = (constraints: InviteEmailConstraints) =>
  new InviteEmailChipsStore(constraints);
