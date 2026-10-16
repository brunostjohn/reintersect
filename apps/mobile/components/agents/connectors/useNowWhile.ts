import { useEffect, useState } from "react";

const TICK_MS = 1000;

export const useNowWhile = (running: boolean) => {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [running]);

  return now;
};
