import { useEffect, useState } from "react";

export const useNow = (tickMs: number) => {
  const [nowMs, setNowMs] = useState(Date.now);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), tickMs);

    return () => clearInterval(timer);
  }, [tickMs]);

  return nowMs;
};
