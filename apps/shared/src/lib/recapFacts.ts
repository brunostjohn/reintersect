import type { SharedRecapFacts } from "$lib/types";
import { m } from "@reintersect/copy/messages";

const SECONDS_PER_MINUTE = 60;

const MINUTES_PER_HOUR = 60;

export const sharedRecapTitle = ({ call }: Pick<SharedRecapFacts, "call">) =>
  call.title?.trim() || m.calls_recap_guest_call_with({ workspace: call.workspaceName });

const formatMinutes = (minutes: number) => {
  if (minutes < MINUTES_PER_HOUR) return m.calls_format_duration_minutes({ minutes });

  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;

  return rest === 0
    ? m.calls_format_duration_hours({ hours })
    : m.calls_format_duration_hours_minutes({ hours, minutes: rest });
};

export const formatCallLength = (durationSeconds: number) =>
  durationSeconds < SECONDS_PER_MINUTE
    ? m.calls_format_length_under_a_minute()
    : formatMinutes(Math.round(durationSeconds / SECONDS_PER_MINUTE));
