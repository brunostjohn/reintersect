import { useEffect, useLayoutEffect, useRef, useState } from "react";

const SENT_HOLD_TIMEOUT_MS = 3000;

interface SentHold {
  readonly messageId: string;
  readonly height: number;
}

export const useSentHold = (height: number) => {
  const [hold, setHold] = useState<SentHold | null>(null);
  const latest = useRef(height);

  useLayoutEffect(() => {
    latest.current = height;
  });

  useEffect(() => {
    if (hold === null) return;

    const release = setTimeout(() => setHold(null), SENT_HOLD_TIMEOUT_MS);

    return () => clearTimeout(release);
  }, [hold]);

  const [onSent] = useState(
    () => (messageId: string) => setHold({ messageId, height: latest.current }),
  );

  return {
    pending: hold?.messageId ?? null,
    onSent,
    heightUntil: (landed: boolean) =>
      hold === null || landed ? height : Math.max(height, hold.height),
  };
};
