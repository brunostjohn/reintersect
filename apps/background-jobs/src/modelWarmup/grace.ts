import { Duration } from "effect";

export const WARMUP_GRACE = Duration.minutes(15);

export const isPastGrace = ({ plannedAt, now }: { plannedAt: number; now: number }) =>
  now - plannedAt > Duration.toMillis(WARMUP_GRACE);
