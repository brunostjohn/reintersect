export const CHAT_MESSAGE_REFERENCES_JOB = "bind-chat-message-references";

const CHAT_MESSAGE_REFERENCES_DELAY_MS = 2000;

const CHAT_MESSAGE_REFERENCES_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
  delay: CHAT_MESSAGE_REFERENCES_DELAY_MS,
} as const;

export const chatMessageReferencesJob = (messageId: string) => ({
  payload: { messageId },
  ...CHAT_MESSAGE_REFERENCES_JOB_OPTIONS,
  deduplication: {
    id: `${CHAT_MESSAGE_REFERENCES_JOB}:${messageId}`,
    ttl: CHAT_MESSAGE_REFERENCES_DELAY_MS,
    extend: true,
    replace: true,
  },
});
