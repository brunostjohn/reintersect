import { Duration } from "effect";

export const SLACK_FILE_PACE = Duration.seconds(10);

export const SLACK_HISTORY_WINDOW_DAYS = [30, 90] as const;
