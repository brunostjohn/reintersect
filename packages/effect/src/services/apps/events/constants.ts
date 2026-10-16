import { Duration } from "effect";

export const APP_STRUCTURE_EVENT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
} as const;

export const APP_CONVERSATION_UPDATED_DELAY = Duration.seconds(30);

const DEDUPLICATION_HEADROOM = Duration.seconds(1);

export const appConversationUpdatedDeduplication = (postId: string) => ({
  id: `app-conversation-updated:${postId}`,
  ttl: Duration.toMillis(Duration.subtract(APP_CONVERSATION_UPDATED_DELAY, DEDUPLICATION_HEADROOM)),
});
