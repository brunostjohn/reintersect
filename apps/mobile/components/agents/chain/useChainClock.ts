import { useEffect, useState } from "react";

const TICK_MS = 1000;

interface ChainClockOptions {
  readonly running: boolean;
  readonly startedAt: number | undefined;
  readonly recordedMs: number | undefined;
}

export const chainTickDelayMs = (startedAt: number | undefined, now: number) => {
  if (startedAt === undefined) return TICK_MS;

  const delay = Math.ceil((now - startedAt) / TICK_MS) * TICK_MS + startedAt - now;

  return delay > 0 ? delay : TICK_MS;
};

const elapsedSince = (startedAt: number | undefined) =>
  startedAt === undefined ? undefined : Math.max(0, Date.now() - startedAt);

export const useChainClock = ({ running, startedAt, recordedMs }: ChainClockOptions) => {
  const [elapsedMs, setElapsedMs] = useState(() => (running ? elapsedSince(startedAt) : undefined));

  useEffect(() => {
    if (!running) return;

    const timer = setTimeout(
      () => setElapsedMs(elapsedSince(startedAt)),
      chainTickDelayMs(startedAt, Date.now()),
    );

    return () => clearTimeout(timer);
  });

  return running ? elapsedMs : (recordedMs ?? elapsedMs);
};
