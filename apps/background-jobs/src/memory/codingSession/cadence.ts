export const CODING_SESSION_IDLE_DELAY_MS = 600_000;

export const CODING_SESSION_MAX_WAIT_MS = 3_600_000;

export const CODING_SESSION_FINAL_DELAY_MS = 5000;

export const CODING_SESSION_MIN_DELAY_MS = 30_000;

export interface CodingSessionExtractionDelayOptions {
  readonly final: boolean;
  readonly nowMillis: number;
  readonly oldestPendingAt: Date;
}

export const codingSessionExtractionDelay = ({
  final,
  nowMillis,
  oldestPendingAt,
}: CodingSessionExtractionDelayOptions) => {
  if (final) return { delayMs: CODING_SESSION_FINAL_DELAY_MS, ceilingReached: false };

  const untilMaxWait = oldestPendingAt.getTime() + CODING_SESSION_MAX_WAIT_MS - nowMillis;

  return untilMaxWait <= CODING_SESSION_MIN_DELAY_MS
    ? { delayMs: CODING_SESSION_MIN_DELAY_MS, ceilingReached: true }
    : { delayMs: Math.min(CODING_SESSION_IDLE_DELAY_MS, untilMaxWait), ceilingReached: false };
};
