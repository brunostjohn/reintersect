import { Duration, Schedule } from "effect";

export { SLACK_FILE_PACE } from "@reintersect/slack-export/constants";

export const SLACK_FILE_PACE_JITTER = 0.3;

export const SLACK_FILE_MAX_BYTES = 100 * 1024 * 1024;

export const SLACK_IMPORT_MAX_TOTAL_BYTES = 5 * 1024 * 1024 * 1024;

export const SLACK_FILE_MAX_ATTEMPTS = 3;

export const SLACK_FILE_DOWNLOAD_TIMEOUT = Duration.minutes(5);

export const SLACK_RATE_LIMIT_DEFAULT_WAIT = Duration.seconds(60);

export const SLACK_RATE_LIMIT_MAX_WAIT = Duration.minutes(15);

export const SLACK_FILES_STALL_GRACE = Duration.minutes(30);

export const PROMOTION_THREADS_PER_JOB = 25;

export const PROMOTED_TITLE_MAX_LENGTH = 80;

export const SLACK_IMPORT_TITLE_DEFAULT_MODEL = "openai/gpt-6-luna";

export const SLACK_IMPORT_TITLE_MAX_OUTPUT_TOKENS = 256;

export const SLACK_IMPORT_TITLE_TIMEOUT = Duration.seconds(30);

export const TITLE_VOICE_REPLY_COUNT = 5;

export const TITLE_VOICE_SAMPLE_COUNT = 8;

export const TITLE_VOICE_SAMPLE_POOL = 40;

export const TITLE_VOICE_SAMPLE_MESSAGE_MAX_CHARS = 280;

export const TITLE_VOICE_SAMPLE_MAX_CHARS = 1600;

export const TITLE_VOICE_MESSAGE_MAX_CHARS = 1500;

export const TITLE_VOICE_REPLY_MAX_CHARS = 300;

export const SLACKBOT_USER_ID = "USLACKBOT";

export const SLACK_CHANNEL_MEMBERS_CONCURRENCY = 3;

export const SLACK_SNAPSHOT_WRITE_CONCURRENCY = 8;

export const SLACK_EMOJI_IMPORT_CONCURRENCY = 3;

export const SLACK_MESSAGES_EXTRAS_WAIT = Duration.minutes(1);

export const SLACK_CIRCLE_PROPOSAL_DEFAULT_MODEL = "anthropic/claude-sonnet-5";

export const SLACK_CIRCLE_PROPOSAL_MAX_OUTPUT_TOKENS = 32_768;

export const SLACK_CIRCLE_PROPOSAL_TIMEOUT = Duration.minutes(5);

export const SLACK_FILE_RETRY_SCHEDULE = Schedule.exponential(Duration.seconds(2)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

export const SLACK_FILE_ATTEMPT_BACKOFF = [
  Duration.minutes(1),
  Duration.minutes(5),
  Duration.minutes(30),
] as const;

export const SLACK_IMPORT_JOB_ATTEMPTS = 3;

export const SLACK_IMPORT_JOB_BACKOFF = { type: "exponential", delay: 5000, jitter: 0.2 } as const;

export const SLACK_PROMOTION_STALL_GRACE = Duration.minutes(30);

export const SLACK_FAILED_IMPORT_TTL = Duration.days(7);

export const SLACK_EXPORT_DAY_FILE_MAX_BYTES = 64 * 1024 * 1024;

export const SLACK_ARCHIVE_BATCH_SIZE = 500;

export const SLACK_THREAD_PARENT_LOOKBACK_DAYS = 365;

export const SLACK_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

export const SLACK_AVATAR_CONCURRENCY = 4;

export const SLACK_MEMORY_MIN_MESSAGES = 3;

export const SLACK_MEMORY_MESSAGE_MAX_CHARS = 4000;

export const SLACK_IMPORT_MEMORY_MAX_UNITS = 1500;

export const SLACK_IMPORT_MEMORY_UNITS_PER_JOB = 10;

export const SLACK_IMPORT_MEMORY_CONCURRENCY = 2;

export const SLACK_IMPORT_MEMORY_STALL_GRACE = Duration.minutes(30);

export const SLACK_IMPORT_MEMORY_GIVE_UP_AFTER = Duration.hours(6);

export const SLACK_FOLD_TRANSACTION_TIMEOUT = Duration.minutes(2);
