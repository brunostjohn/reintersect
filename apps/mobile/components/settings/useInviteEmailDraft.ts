import type { InviteChip, InviteConstraints } from "@/components/settings/inviteEmailChips";
import type { BulkInviteOutcome } from "@/components/settings/members/types";
import { m } from "@reintersect/copy/messages";
import { useState } from "react";
import {
  circleMemberIdsOf,
  endsWithEmailSeparator,
  exceedsInviteLimit,
  inviteChipErrors,
  inviteEmailTokens,
  isInviteEmail,
  revalidateInviteChips,
  stageInviteTokens,
  validInviteEmails,
} from "@/components/settings/inviteEmailChips";

export interface InviteEmailFieldProps {
  constraints: InviteConstraints;
  sending: boolean;
  onSend: (
    emails: ReadonlyArray<string>,
    circleMemberIds: ReadonlyArray<string>,
  ) => Promise<BulkInviteOutcome | null>;
}

export const useInviteEmailDraft = ({ constraints, sending, onSend }: InviteEmailFieldProps) => {
  const [input, setInput] = useState("");
  const [chips, setChips] = useState<ReadonlyArray<InviteChip>>([]);
  const [limitReached, setLimitReached] = useState(false);

  const errors = inviteChipErrors(chips, limitReached);
  const hasRejected = chips.some((chip) => chip.status === "rejected");
  const canSubmit =
    !(sending || limitReached || hasRejected) &&
    (validInviteEmails(chips).length > 0 ||
      circleMemberIdsOf(chips).length > 0 ||
      isInviteEmail(input));

  const stage = (value: string) => {
    const tokens = inviteEmailTokens(value);
    if (tokens.length === 0) return false;
    if (exceedsInviteLimit(chips, tokens.length)) {
      setLimitReached(true);
      return false;
    }
    setChips(stageInviteTokens({ chips, constraints, tokens }));
    return true;
  };

  const send = async () => {
    const queued = new Set(validInviteEmails(chips));
    const tokens = inviteEmailTokens(input).filter((email) => !queued.has(email));
    const next = revalidateInviteChips(
      stageInviteTokens({ chips, constraints, tokens }),
      constraints,
    );
    if (next.some((chip) => chip.status === "rejected")) {
      setChips(next);
      setInput("");
      return;
    }
    if (exceedsInviteLimit(next, 0)) {
      setLimitReached(true);
      return;
    }
    const emails = validInviteEmails(next);
    const circleMemberIds = circleMemberIdsOf(next);
    if (emails.length === 0 && circleMemberIds.length === 0) return;
    const outcome = await onSend(emails, circleMemberIds);
    if (outcome === null) return;
    setInput("");
    setChips(outcome.failedEmails.map((email) => ({ email, status: "valid" as const })));
  };

  const submit = () => {
    if (canSubmit) void send();
  };

  const changeInput = (value: string) => {
    setInput(value);
    setLimitReached(false);
    if (endsWithEmailSeparator(value) && stage(value)) setInput("");
  };

  const commitInput = () => {
    if (stage(input)) setInput("");
  };

  const removeChip = (chip: InviteChip) => {
    setLimitReached(false);
    setChips(
      revalidateInviteChips(
        chips.filter((item) => item !== chip),
        constraints,
      ),
    );
  };

  return {
    canSubmit,
    changeInput,
    chips,
    commitInput,
    errors,
    input,
    removeChip,
    sendLabel: sending ? m.common_status_inviting() : m.mobile_settings_invites_send_invite(),
    sending,
    submit,
  };
};

export type InviteEmailDraft = ReturnType<typeof useInviteEmailDraft>;
