import { Duration } from "effect";

export const STRUCTURING_LOCK_PREFIX = "structuring:circle:";

export const PLACE_TARGET_LIMIT = 10;

export const STREAM_WINDOW = 40;

export const LOOKAHEAD_LIMIT = 20;

export const CARD_LAST_MESSAGES = 3;

export const CARD_MESSAGE_WINDOW = 40;

export const DORMANT_SEARCH_LIMIT = 12;

export const PROVISIONAL_BELOW = 0.7;

export const UNPRICED_CALL_USD = 0.05;

export const RECHECK_DELAY = Duration.seconds(50);

export const LIVE_CARD_WINDOW = Duration.hours(2);

export const RETITLE_GROWTH = 2;

export const RETITLE_AFTER = Duration.minutes(2);

export const WHY_MAX_CHARACTERS = 200;
