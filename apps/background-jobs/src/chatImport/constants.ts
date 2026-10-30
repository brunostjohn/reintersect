import { Duration, Schedule } from "effect";

export { SLACK_FILE_PACE } from "@reintersect/slack-export/constants";

export const SLACK_FILE_PACE_JITTER = 0.3;

export const CHAT_IMPORT_FILE_MAX_BYTES = 100 * 1024 * 1024;

export const CHAT_IMPORT_MAX_TOTAL_BYTES = 5 * 1024 * 1024 * 1024;

export const CHAT_IMPORT_FILE_MAX_ATTEMPTS = 3;

export const SLACK_FILE_DOWNLOAD_TIMEOUT = Duration.minutes(5);

export const SLACK_RATE_LIMIT_DEFAULT_WAIT = Duration.seconds(60);

export const SLACK_RATE_LIMIT_MAX_WAIT = Duration.minutes(15);

export const CHAT_IMPORT_FILES_STALL_GRACE = Duration.minutes(30);

export const PROMOTION_THREADS_PER_JOB = 25;

export const PROMOTED_TITLE_MAX_LENGTH = 80;

export const CHAT_IMPORT_TITLE_DEFAULT_MODEL = "openai/gpt-6-luna";

export const CHAT_IMPORT_TITLE_MAX_OUTPUT_TOKENS = 256;

export const TITLE_VOICE_REPLY_COUNT = 5;

export const TITLE_VOICE_SAMPLE_COUNT = 8;

export const TITLE_VOICE_SAMPLE_POOL = 40;

export const TITLE_VOICE_SAMPLE_MESSAGE_MAX_CHARS = 280;

export const TITLE_VOICE_SAMPLE_MAX_CHARS = 1600;

export const TITLE_VOICE_MESSAGE_MAX_CHARS = 1500;

export const TITLE_VOICE_REPLY_MAX_CHARS = 300;

export const TITLE_VOICE_ECHO_COVERAGE = 0.75;

export const SLACKBOT_USER_ID = "USLACKBOT";

export const SLACK_CHANNEL_MEMBERS_CONCURRENCY = 3;

export const SLACK_SEARCH_SCOPE = "search:read";

export const SLACK_ACTIVITY_SEARCH_PACE = Duration.seconds(3);

export const SLACK_ACTIVITY_SEARCH_PACE_JITTER = 0.25;

export const SLACK_ACTIVITY_SWEEP_GRACE = Duration.seconds(60);

export const SLACK_ACTIVITY_SWEEP_PAGE_SIZE = 100;

export const SLACK_ACTIVITY_PROBE_SAMPLE_SIZE = 20;

export const SLACK_ACTIVITY_BOT_NAMES_LIMIT = 5;

export const CHAT_IMPORT_EMOJI_CONCURRENCY = 3;

export const CHAT_IMPORT_MESSAGES_EXTRAS_WAIT = Duration.minutes(1);

export const SLACK_FILE_RETRY_SCHEDULE = Schedule.exponential(Duration.seconds(2)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

export const CHAT_IMPORT_FILE_ATTEMPT_BACKOFF = [
  Duration.minutes(1),
  Duration.minutes(5),
  Duration.minutes(30),
] as const;

export const CHAT_IMPORT_JOB_ATTEMPTS = 3;

export const CHAT_IMPORT_JOB_BACKOFF = { type: "exponential", delay: 5000, jitter: 0.2 } as const;

export const CHAT_IMPORT_PROMOTION_STALL_GRACE = Duration.minutes(30);

export const CHAT_IMPORT_FAILED_TTL = Duration.days(7);

export const SLACK_EXPORT_DAY_FILE_MAX_BYTES = 64 * 1024 * 1024;

export const CHAT_IMPORT_ARCHIVE_BATCH_SIZE = 500;

export const SLACK_THREAD_PARENT_LOOKBACK_DAYS = 365;

export const CHAT_IMPORT_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

export const CHAT_IMPORT_AVATAR_CONCURRENCY = 4;

export const CHAT_IMPORT_MEMORY_MESSAGE_MAX_CHARS = 4000;

export const CHAT_IMPORT_MEMORY_MAX_UNITS = 30_000;

export const CHAT_IMPORT_MEMORY_UNITS_PER_JOB = 48;

export const CHAT_IMPORT_MEMORY_CONCURRENCY = 12;

export const CHAT_IMPORT_MEMORY_PART_CHARS = 48_000;

export const CHAT_IMPORT_MEMORY_MESSAGE_OVERHEAD_CHARS = 96;

export const CHAT_IMPORT_MEMORY_PLAN_CHUNK_UNITS = 1000;

export const CHAT_IMPORT_MEMORY_PLAN_TTL = Duration.days(7);

export const CHAT_IMPORT_MEMORY_STALL_GRACE = Duration.minutes(30);

export const CHAT_IMPORT_MEMORY_GIVE_UP_AFTER = Duration.hours(6);
