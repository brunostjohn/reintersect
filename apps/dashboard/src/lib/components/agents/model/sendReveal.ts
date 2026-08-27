const CHAIN_HOLD_MIN_MS = 2000;
const CHAIN_HOLD_MAX_MS = 3000;
const USER_MESSAGE_REVEAL_MS = 200;
const CHAIN_REVEAL_MS = 150;
const SEND_REVEAL_REANCHOR_MS = 1000;
const SEND_REVEAL_VALIDITY_MS = 6000;

interface SendRevealSequence {
  startedAt: number | null;
}

interface SendReveal {
  markedAt: number;
  offsetMs: number;
  revealMs: number;
  sequence: SendRevealSequence;
}

interface SendRevealIds {
  userMessageId: string;
  assistantMessageId: string;
}

const revealsByMessageId = new Map<string, SendReveal>();

const isExpired = ({ markedAt }: SendReveal, now: number) =>
  now - markedAt > SEND_REVEAL_VALIDITY_MS;

const hasPlayed = ({ offsetMs, revealMs, sequence }: SendReveal, now: number) =>
  sequence.startedAt !== null && sequence.startedAt + offsetMs + revealMs <= now;

const shouldReanchor = (reveal: SendReveal, now: number) =>
  reveal.sequence.startedAt === null ||
  (hasPlayed(reveal, now) && now - reveal.markedAt <= SEND_REVEAL_REANCHOR_MS);

export const markSendReveal = ({ userMessageId, assistantMessageId }: SendRevealIds) => {
  const markedAt = Date.now();
  const holdMs = Math.round(
    CHAIN_HOLD_MIN_MS + Math.random() * (CHAIN_HOLD_MAX_MS - CHAIN_HOLD_MIN_MS),
  );
  const sequence: SendRevealSequence = { startedAt: null };

  for (const [messageId, reveal] of revealsByMessageId) {
    if (isExpired(reveal, markedAt)) revealsByMessageId.delete(messageId);
  }

  revealsByMessageId.set(userMessageId, {
    markedAt,
    offsetMs: 0,
    revealMs: USER_MESSAGE_REVEAL_MS,
    sequence,
  });
  revealsByMessageId.set(assistantMessageId, {
    markedAt,
    offsetMs: holdMs,
    revealMs: CHAIN_REVEAL_MS,
    sequence,
  });

  return markedAt + holdMs;
};

export const getSendRevealDelayMs = (messageId: string) => {
  const reveal = revealsByMessageId.get(messageId);

  if (reveal === undefined) return;

  const now = Date.now();

  if (isExpired(reveal, now)) {
    revealsByMessageId.delete(messageId);
    return;
  }

  const startedAt = shouldReanchor(reveal, now) ? now : (reveal.sequence.startedAt ?? now);
  reveal.sequence.startedAt = startedAt;

  return startedAt + reveal.offsetMs - now;
};
