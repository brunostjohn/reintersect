import type { InviteChip } from "@/components/settings/inviteEmailChips";
import { m } from "@reintersect/copy/messages";
import { CALL_INVITEES_MAX, CALL_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Array, Duration, Option } from "effect";

export const CALL_DURATION_OPTIONS = [15, 30, 45, 60, 90] as const;

const TIME_STEP_MS = Duration.toMillis(Duration.minutes(15));

export type ScheduleCallInvalidReason = "past_time" | "too_many_emails";

export interface ScheduleCallDraft {
  startMs: number;
  inviteEmailCount: number;
  nowMs: number;
}

export const nextQuarterHour = (nowMs: number) =>
  Math.ceil((nowMs + 1) / TIME_STEP_MS) * TIME_STEP_MS;

export const validateScheduleCall = ({
  startMs,
  inviteEmailCount,
  nowMs,
}: ScheduleCallDraft): ScheduleCallInvalidReason | undefined => {
  if (startMs <= nowMs) return "past_time";
  if (inviteEmailCount > CALL_INVITEES_MAX) return "too_many_emails";

  return undefined;
};

export const SCHEDULE_CALL_ERRORS = {
  past_time: m.calls_schedule_error_past_time(),
  too_many_emails: m.calls_schedule_error_too_many_emails({ max: CALL_INVITEES_MAX }),
} satisfies Record<ScheduleCallInvalidReason, string>;

export const normalizeCallTitle = (title: string) => {
  const trimmed = title.trim().slice(0, CALL_TITLE_MAX_LENGTH).trim();

  return trimmed === "" ? undefined : trimmed;
};

export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const deviceTimeZoneName = () => {
  const zone = deviceTimeZone();

  try {
    return (
      new Intl.DateTimeFormat(undefined, { timeZoneName: "long" })
        .formatToParts(Date.now())
        .find(({ type }) => type === "timeZoneName")?.value ?? zone
    );
  } catch {
    return zone;
  }
};

const REJECTION_ORDER = ["invalidEmail", "pendingInvite", "alreadyAdded"] as const;

type RejectionReason = (typeof REJECTION_ORDER)[number];

interface RejectedEmailsInput {
  count: number;
  emails: string;
}

const REJECTION_ERRORS: Record<RejectionReason, (input: RejectedEmailsInput) => string> = {
  invalidEmail: m.calls_invite_error_invalid_email,
  pendingInvite: m.calls_invite_error_already_invited,
  alreadyAdded: m.calls_invite_error_added_twice,
};

export const rejectedEmailErrors = (chips: ReadonlyArray<InviteChip>) =>
  Array.filterMap(REJECTION_ORDER, (reason) => {
    const emails = chips
      .filter((chip) => chip.status === "rejected" && chip.reason === reason)
      .map(({ email }) => email);

    return emails.length === 0
      ? Option.none()
      : Option.some(REJECTION_ERRORS[reason]({ count: emails.length, emails: emails.join(", ") }));
  });
