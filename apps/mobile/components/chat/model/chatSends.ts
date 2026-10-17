import { Duration, Option } from "effect";

export const SENT_MEMORY_MS = Duration.toMillis(Duration.minutes(2));

type SentListener = (messageId: string) => void;

export interface SentLedger {
  readonly note: (messageId: string, at: number) => void;
  readonly sentAt: (messageId: string) => Option.Option<number>;
  readonly subscribe: (listener: SentListener) => () => void;
}

export const createSentLedger = (memoryMs = SENT_MEMORY_MS): SentLedger => {
  const sent = new Map<string, number>();
  const listeners = new Set<SentListener>();

  const forgetBefore = (cutoff: number) => {
    for (const [messageId, at] of sent) if (at < cutoff) sent.delete(messageId);
  };

  return {
    note: (messageId, at) => {
      forgetBefore(at - memoryMs);
      sent.set(messageId, at);
      for (const listener of listeners) listener(messageId);
    },
    sentAt: (messageId) => Option.fromNullable(sent.get(messageId)),
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
};

export const chatSends = createSentLedger();

export const wasSentHere = (messageId: string) => Option.isSome(chatSends.sentAt(messageId));
