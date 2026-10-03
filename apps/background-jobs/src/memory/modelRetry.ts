import { Duration } from "effect";

export const MEMORY_MODEL_RETRY_BASE = Duration.seconds(2);
export const MEMORY_MODEL_RETRY_DELAY_CAP = Duration.seconds(20);
export const MEMORY_MODEL_RETRY_TOTAL_BUDGET = Duration.minutes(4);
