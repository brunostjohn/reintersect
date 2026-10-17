import { useEffect, useState } from "react";

export const useShownAfter = (delayMs: number) => {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setShown(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);

  return shown;
};
