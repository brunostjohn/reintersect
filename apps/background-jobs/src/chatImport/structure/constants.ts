import { Duration } from "effect";

export const STRUCTURE_WINDOW = Duration.days(90);

export const STRUCTURE_WEEK = Duration.days(7);

export const STRUCTURE_CARD_LOOKAHEAD = Duration.hours(48);

export const STRUCTURE_LIVE_PENDING_WINDOW = Duration.minutes(2);

export const STRUCTURE_BACKOFF = Duration.seconds(10);

export const STRUCTURE_CIRCLE_LANES = 16;

export const STRUCTURE_CARDS_PER_STEP = 8;

export const STRUCTURE_LANE_ATTEMPTS = 3;

export const STRUCTURE_OUTAGE_LANES = 2;

export const STRUCTURE_OUTAGE_MAX_HOLDS = 12;

export const STRUCTURE_FAILED_STEP_DELAY = Duration.minutes(5);

export const STRUCTURE_PLACE_BATCH = 15;

export const STRUCTURE_STREAM_WINDOW = 45;
