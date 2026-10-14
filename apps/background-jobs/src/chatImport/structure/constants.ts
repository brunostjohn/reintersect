import { Duration } from "effect";

export const STRUCTURE_WINDOW = Duration.days(90);

export const STRUCTURE_WEEK = Duration.days(7);

export const STRUCTURE_CARD_LOOKAHEAD = Duration.hours(48);

export const STRUCTURE_LIVE_PENDING_WINDOW = Duration.minutes(2);

export const STRUCTURE_BACKOFF = Duration.seconds(10);

export const STRUCTURE_CARDS_PER_STEP = 2;

export const STRUCTURE_FAILED_STEP_DELAY = Duration.minutes(5);
