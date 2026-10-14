import { MAX_AWAY_MS } from "$lib/components/calls/room/awayState.svelte";
import { parseWhen } from "$lib/components/time/whenTime";

export const STEP_OUT_DEFAULT_MINUTES = [5, 10, 20] as const;

const CLOCK = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

export const formatAwayClock = (untilMs: number) => CLOCK.format(untilMs);

export const parseStepOutTime = (input: string, nowMs: number) =>
  parseWhen(input, { now: nowMs, maxMs: MAX_AWAY_MS });
