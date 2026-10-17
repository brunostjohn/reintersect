import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Duration } from "effect";
import { useEffect, useState } from "react";

const STARTUP_IDLE_TIMEOUT_MS = Duration.toMillis(Duration.seconds(2));
const STARTUP_IDLE_SETTLE_MS = Duration.toMillis(Duration.seconds(1));

export const useStartupIdle = () => {
  const [circles, details] = useQuery(queries.circles.myCircles());
  const ready = circles.length > 0 || details.type === "complete";
  const [idle, setIdle] = useState(false);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    if (idle || !ready) return;

    const request = globalThis.requestIdleCallback;
    if (request === undefined) {
      const timer = setTimeout(() => setIdle(true), STARTUP_IDLE_TIMEOUT_MS);
      return () => clearTimeout(timer);
    }

    const handle = request(() => setIdle(true), { timeout: STARTUP_IDLE_TIMEOUT_MS });
    return () => globalThis.cancelIdleCallback(handle);
  }, [idle, ready]);

  useEffect(() => {
    if (settled || !idle) return;

    const timer = setTimeout(() => setSettled(true), STARTUP_IDLE_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [idle, settled]);

  return settled;
};
