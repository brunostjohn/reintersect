import { Duration, HashSet } from "effect";

export const ECHO_WINDOW_MS = 30_000;

export const ECHO_MIN_WINDOW_CHARS = 40;

export const ECHO_MEMORY_LIMIT = 6;

export const ECHO_ENTITY_COVERAGE_WEIGHT = 0.6;

export const ECHO_TEXT_COVERAGE_WEIGHT = 0.4;

export const ECHO_MIN_SCORE = 0.7;

export const ECHO_SEARCH_TERM_LIMIT = 10;

export const ECHO_MIN_SHARED_ENTITIES = 1;

export const ECHO_PAST_CALL_LIMIT = 3;

export const ECHO_PAST_CALL_MIN_SCORE = 0.6;

export const ECHO_PAST_CALL_MIN_MINUTES = 2;

export const ECHO_FILLER_WORDS = HashSet.make("should", "could", "must", "might", "shall");

export const ECHO_KEPT_MIN_JACCARD = 0.35;

export const COUNTERPART_KEPT_MIN_OVERLAP = 0.6;

export const COUNTERPART_KEPT_MIN_SHARED_WORDS = 2;

export const ECHO_THROTTLE = Duration.seconds(30);

export const ECHO_BUDGET = Duration.millis(400);

export const KEPT_BUDGET = Duration.seconds(2);

export const ECHO_FLAG_CACHE_TTL = Duration.minutes(5);

export const ECHO_FLAG_CACHE_CAPACITY = 256;

export const ROOM_RELATIONSHIP_TTL = Duration.minutes(1);

export const LIVE_MEMORY_REACH_TTL = Duration.minutes(1);

export const KEPT_PHRASES = [
  "i sent",
  "i've sent",
  "i've done",
  "that's done",
  "it's done",
  "shipped",
  "merged",
  "booked",
  "posted",
] as const;

export const COUNTERPART_KEPT_PHRASES = [
  ...KEPT_PHRASES,
  "we sent",
  "we've sent",
  "we have sent",
  "we've done",
  "we shared",
  "we've shared",
] as const;

export const AGREEMENT_PHRASES = [
  "we decided",
  "let's go with",
  "so we agree",
  "the decision is",
  "we're going with",
] as const;

export const PROMISE_PHRASES = [
  "i'll",
  "i will",
  "i can take",
  "leave it with me",
  "i'm on it",
] as const;

export const MOMENT_TEXT_MAX_CHARS = 240;

export const MENTION_MIN_NAME_LENGTH = 3;

export const LIVE_MINUTE = Duration.minutes(1);

export const HEADLINE_MAX_CHARS = 60;

export const LIVE_HOOK_TIMEOUT = Duration.seconds(5);

export const LIVE_MINUTE_HOOK_TIMEOUT = Duration.seconds(15);

export const NOTE_PHRASES = ["note for", "message for", "tell", "remind"] as const;

export const NOTE_LET_KNOW = { before: "let", after: "know" } as const;

export const NOTE_LEAVE_VERBS = ["leave", "leaving", "drop", "send"] as const;

export const NOTE_LEAVE_NOUNS = ["note", "message"] as const;

export const NOTE_MIN_WORDS = 3;

export const NOTE_CONTINUATION_LINES = 3;

export const NOTE_CONTINUATION_GAP_MS = 2000;

export const NOTE_VALID_FOR = Duration.days(7);

export const NOTE_RETRY_WINDOW = Duration.minutes(5);

export const CALL_NOTE_EXTRACTION_VERSION = "call-note-1";

export const REQUEST_PHRASES = [
  "can we get",
  "can someone",
  "could someone",
  "can you pull",
  "can we check",
  "can we look up",
  "let's find out",
  "we need to find out",
  "someone should",
  "pull up",
  "look into",
] as const;
