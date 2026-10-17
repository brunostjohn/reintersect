import { useEffect, useState } from "react";

interface NowState {
  readonly tickMs: number;
  readonly resetKey: string | undefined;
  readonly nowMs: number;
}

export const useNow = (tickMs: number, resetKey?: string) => {
  const [now, setNow] = useState<NowState>(() => ({ tickMs, resetKey, nowMs: Date.now() }));

  if (now.tickMs !== tickMs || now.resetKey !== resetKey) {
    setNow({ tickMs, resetKey, nowMs: Date.now() });
  }

  useEffect(() => {
    const timer = setInterval(
      () => setNow((current) => ({ ...current, nowMs: Date.now() })),
      tickMs,
    );

    return () => clearInterval(timer);
  }, [tickMs]);

  return now.nowMs;
};
