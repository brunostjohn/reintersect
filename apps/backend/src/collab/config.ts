import { Config, Duration, Effect, Option, Redacted } from "effect";

export const StoryCollabTicketSecret = Config.redacted("STORY_COLLAB_TICKET_SECRET");

export const configuredTicketSecret = StoryCollabTicketSecret.pipe(
  Effect.map((secret) => Option.liftPredicate(secret, (value) => Redacted.value(value).length > 0)),
  Effect.catchTag("ConfigError", () => Effect.succeedNone),
);

export const STORY_COLLAB_TICKET_SECRET_MISSING =
  "Story collab is off here: STORY_COLLAB_TICKET_SECRET is not set";

export const StoryCollabServiceSecret = Config.redacted("STORY_COLLAB_SERVICE_SECRET");

export const STORY_COLLAB_PASS_DEBOUNCE = Duration.millis(30);

export const STORY_COLLAB_PASS_DEBOUNCE_MAX = Duration.millis(50);

export const STORY_COLLAB_FLUSH_INTERVAL = Duration.seconds(1);

export const STORY_COLLAB_LEASE_TTL = Duration.seconds(8);

export const STORY_COLLAB_LEASE_RENEW_INTERVAL = Duration.seconds(2);

export const STORY_COLLAB_LEASE_MARGIN = Duration.seconds(3);

export const STORY_COLLAB_TICKET_TTL = Duration.seconds(120);

export const STORY_COLLAB_ACCESS_RECHECK_INTERVAL = Duration.seconds(30);

export const STORY_COLLAB_WIDENED_MOVE_GRACE = Duration.seconds(5);

export const STORY_COLLAB_REVOKED_CLOSE_CODE = 4403;

export const STORY_COLLAB_MOVED_CLOSE_CODE = 4205;

export const STORY_COLLAB_EPOCH_CLOSE_CODE = 4410;

export const STORY_COLLAB_ROOMS_STALE_CLOSE_DELAY = Duration.seconds(3);

export const STORY_COLLAB_REPLAY_TAIL_DELAY = Duration.seconds(5);

export const STORY_COLLAB_PRESENCE_HEARTBEAT_INTERVAL = Duration.seconds(10);

export const STORY_COLLAB_PRESENCE_EXPIRY = Duration.seconds(30);

export const STORY_COLLAB_AWARENESS_REFRESH_INTERVAL = Duration.seconds(15);

export const STORY_COLLAB_RPC_TIMEOUT = Duration.seconds(3);

export const STORY_COLLAB_REDIS_INITIAL_SYNC_TIMEOUT_MS = 3000;

export const STORY_COLLAB_EDIT_SESSION_IDLE = Duration.seconds(10);

export const STORY_COLLAB_EDIT_SESSION_SWEEP = Duration.seconds(1);

export const STORY_COLLAB_EDIT_RECORD_TIMEOUT = Duration.seconds(5);

export const STORY_COLLAB_EDITOR_WINDOW = Duration.seconds(10);

export const STORY_COLLAB_EDITOR_IDS_CAP = 8;

export const STORY_COLLAB_ATTRIBUTION_COALESCE = Duration.millis(250);

export const STORY_COLLAB_MAX_INBOUND_FRAME_BYTES = 2 * 1024 * 1024;

export const STORY_COLLAB_FRAME_TOO_LARGE_CLOSE_CODE = 1009;

export const STORY_COLLAB_COMPACT_UPDATE_COUNT = 200;

export const STORY_COLLAB_COMPACT_UPDATE_BYTES = 512 * 1024;

export const STORY_COLLAB_WAL_MAX_LENGTH = 50_000;

export const STORY_COLLAB_WAL_TTL = Duration.hours(24);

export const STORY_COLLAB_WAL_PAGE_SIZE = 256;
