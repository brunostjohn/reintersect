import type { InviteChip, InviteConstraints } from "@/components/settings/inviteEmailChips";
import { CALL_INVITEES_MAX } from "@reintersect/zero/mutations";
import { useState } from "react";
import { rejectedEmailErrors } from "@/components/calls/schedule/scheduleCallFields";
import {
  endsWithEmailSeparator,
  inviteEmailTokens,
  revalidateInviteChips,
  stageInviteTokens,
  validInviteEmails,
} from "@/components/settings/inviteEmailChips";

const NO_EMAILS: ReadonlySet<string> = new Set();

export const useGuestEmails = (pendingInviteEmails: ReadonlySet<string> = NO_EMAILS) => {
  const [chips, setChips] = useState<ReadonlyArray<InviteChip>>([]);
  const [input, setInput] = useState("");
  const constraints: InviteConstraints = {
    currentUserEmail: "",
    memberEmails: NO_EMAILS,
    pendingInviteEmails,
  };

  const stage = (value: string) => {
    const tokens = inviteEmailTokens(value);
    const next = stageInviteTokens({ chips, constraints, tokens });

    setChips(next);
    setInput("");
    return next;
  };

  const emails = validInviteEmails(chips);

  return {
    chips,
    input,
    emails,
    errors: rejectedEmailErrors(chips),
    tooMany: emails.length > CALL_INVITEES_MAX,
    hasRejected: chips.some((chip) => chip.status === "rejected"),
    change: (value: string) => {
      if (endsWithEmailSeparator(value) && inviteEmailTokens(value).length > 0) {
        stage(value);
        return;
      }
      setInput(value);
    },
    commit: () => (input.trim() === "" ? chips : stage(input)),
    remove: (chip: InviteChip) =>
      setChips(
        revalidateInviteChips(
          chips.filter((item) => item !== chip),
          constraints,
        ),
      ),
  };
};

export type GuestEmails = ReturnType<typeof useGuestEmails>;
