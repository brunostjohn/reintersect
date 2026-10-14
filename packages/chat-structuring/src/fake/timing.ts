import type { Prng } from "#script/index";

export const PLACE_DELAY_MS = 1200;

export const BATCH_DELAY_MS = 30_000;

export const RECHECK_DELAY_MS = 55_000;

export const TITLE_DELAY_MS = 2000;

export const CARD_DELAY_MS = 3000;

export const CALL_TOPIC_DELAY_MS = 5000;

export const jittered = (prng: Prng, delayMs: number) =>
  Math.round(delayMs * (0.75 + 0.5 * prng.float()));
