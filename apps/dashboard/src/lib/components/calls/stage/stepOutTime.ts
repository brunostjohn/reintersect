import { parseDate } from "chrono-node";
import { MAX_AWAY_MS } from "$lib/components/calls/room/awayState.svelte";

export const STEP_OUT_DEFAULT_MINUTES = [5, 10, 20] as const;

export type StepOutTime =
  | { readonly status: "empty" }
  | { readonly status: "unparsed" }
  | { readonly status: "past"; readonly untilMs: number }
  | { readonly status: "tooFar"; readonly untilMs: number }
  | { readonly status: "ready"; readonly untilMs: number };

const MINUTES_PATTERN = /^(?:back\s+)?(?:in|for)?\s*(\d{1,3})\s*(?:m|mins?|minutes?)?$/iu;

const HOUR_PATTERN = /^(?:back\s+)?(?:until|till|til|at)\s+(\d{1,2})$/iu;

const LEAD_PATTERN = /^(?:back\s+at|back|until|till|til)\s+/iu;

const HOUR_MS = 60 * 60_000;

const DAY_MS = 24 * HOUR_MS;

const CLOCK = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

export const formatAwayClock = (untilMs: number) => CLOCK.format(untilMs);

const nextHour = (hour: number, nowMs: number) => {
  const today = new Date(nowMs).setHours(hour, 0, 0, 0);
  const candidates = hour < 12 ? [today, today + 12 * HOUR_MS] : [today];

  return candidates.find((candidate) => candidate > nowMs) ?? today + DAY_MS;
};

const resolveUntil = (input: string, nowMs: number) => {
  const minutes = MINUTES_PATTERN.exec(input)?.[1];

  if (minutes !== undefined) return nowMs + Number(minutes) * 60_000;

  const hour = HOUR_PATTERN.exec(input)?.[1];

  if (hour !== undefined && Number(hour) < 24) return nextHour(Number(hour), nowMs);

  return (
    parseDate(input.replace(LEAD_PATTERN, ""), new Date(nowMs), { forwardDate: true })?.getTime() ??
    null
  );
};

export const parseStepOutTime = (input: string, nowMs: number): StepOutTime => {
  const trimmed = input.trim();

  if (trimmed === "") return { status: "empty" };

  const untilMs = resolveUntil(trimmed, nowMs);

  if (untilMs === null) return { status: "unparsed" };
  if (untilMs <= nowMs) return { status: "past", untilMs };
  if (untilMs - nowMs > MAX_AWAY_MS) return { status: "tooFar", untilMs };

  return { status: "ready", untilMs };
};
