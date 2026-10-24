import { Duration } from "effect";

export const EXECUTE_ITEM_TIMEOUT = Duration.minutes(15);

export const EXECUTE_MAX_ITEMS = 25;

export const EXECUTE_CONCURRENCY = 5;

export const EXECUTE_SNAPSHOT_WINDOW = Duration.millis(150);

export const EXECUTE_SNAPSHOT_BATCH = 64;

export const READ_ONLY_REFUSAL_MESSAGE =
  "This tool can change data, and Reintersect only reads when it speaks up on its own.";
