export const QUICK_RECONNECT_MS: ReadonlyArray<number> = [250, 500, 1000];
export const RECONNECT_BASE_DELAY_MS = 1000;
export const RECONNECT_MAX_DELAY_MS = 30_000;

export const reconnectDelay = (attempt: number, random: number) => {
  const quick = QUICK_RECONNECT_MS[attempt];
  if (quick !== undefined) return quick;

  const exponent = attempt - QUICK_RECONNECT_MS.length + 1;

  return random * Math.min(RECONNECT_MAX_DELAY_MS, RECONNECT_BASE_DELAY_MS * 2 ** exponent);
};
