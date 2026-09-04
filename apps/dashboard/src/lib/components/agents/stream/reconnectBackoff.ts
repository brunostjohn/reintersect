export const RECONNECT_SETTLE_DELAY_MS = 1500;
export const RECONNECT_BASE_DELAY_MS = 1000;
export const RECONNECT_MAX_DELAY_MS = 15_000;
export const RECONNECT_MAX_ATTEMPTS = 8;

interface ReconnectDelayOptions {
  attempts: number;
  hasAttachedToStream: boolean;
  random: () => number;
}

export const reconnectDelayMs = ({
  attempts,
  hasAttachedToStream,
  random,
}: ReconnectDelayOptions) => {
  if (!hasAttachedToStream) return 0;

  const ceiling = Math.min(RECONNECT_MAX_DELAY_MS, RECONNECT_BASE_DELAY_MS * 2 ** attempts);

  return RECONNECT_SETTLE_DELAY_MS + Math.floor(random() * ceiling);
};
