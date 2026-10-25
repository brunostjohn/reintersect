import type { ChatCallEventState } from "@/components/chat/model/chatCallEvent";
import type { CallCard } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";

const SECONDS_PER_MINUTE = 60;

const SCHEDULED_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
  ...CLOCK_HOUR_OPTIONS,
});

type CallCardStatusSource = Pick<
  CallCard,
  "status" | "nobodyJoined" | "scheduledFor" | "durationSeconds"
>;

export const callCardStatusText = (card: CallCardStatusSource) => {
  if (card.status === "live") return m.circle_chat_stream_call_live();
  if (card.nobodyJoined) return m.circle_chat_stream_call_nobody_joined();
  if (card.status === "cancelled") return m.circle_chat_stream_call_cancelled();
  if (card.status === "scheduled" && card.scheduledFor !== null) {
    return m.circle_chat_stream_call_scheduled({
      time: SCHEDULED_FORMAT.format(card.scheduledFor),
    });
  }
  if (card.status === "scheduled") return m.circle_chat_stream_call_waiting();
  if (card.durationSeconds === null) return m.circle_chat_stream_call_ended_short();

  return m.circle_chat_stream_call_ended({
    count: Math.max(1, Math.round(card.durationSeconds / SECONDS_PER_MINUTE)),
  });
};

export const callCardJoinable = ({ status }: Pick<CallCard, "status">) =>
  status === "live" || status === "scheduled";

interface CallEventTitleOptions {
  readonly state: ChatCallEventState;
  readonly caller: boolean;
}

export const callEventTitle = ({ state, caller }: CallEventTitleOptions) => {
  if (state === "recap") return m.dms_chat_call_recap();
  if (state === "declined") return m.calls_dm_row_declined_callee();
  if (state === "missed") return caller ? m.calls_dm_no_answer() : m.calls_dm_ring_missed();

  return m.circle_chat_stream_call_untitled({ noun: "call" });
};

interface CallEventStatusOptions {
  readonly state: ChatCallEventState;
  readonly minutes: number | null;
}

export const callEventStatusText = ({ state, minutes }: CallEventStatusOptions) => {
  if (state === "ringing") return m.dms_chat_call_ringing();
  if (state === "live") return m.circle_chat_stream_call_live();
  if (minutes === null) return m.circle_chat_stream_call_ended_short();

  return m.circle_chat_stream_call_ended({ count: minutes });
};

export const callEventUnanswered = (state: ChatCallEventState) =>
  state === "missed" || state === "declined";

export const callBackLabel = (caller: boolean) =>
  caller ? m.calls_dm_call_again() : m.calls_dm_ring_call_back();
