import { useZero } from "@reintersect/database/zero/react";
import { useEffect } from "react";
import { useStartupIdle } from "@/hooks/useStartupIdle";
import { StartupPrefetches } from "@/lib/prefetch/startup/StartupPrefetches";
import { subscribeRouteSnapshot } from "@/lib/routeSnapshot";
import { notePrefetchNavigation, prefetchScheduler } from "./scheduler";

export const AppPrefetches = () => {
  const zero = useZero();
  const idle = useStartupIdle();

  useEffect(() => {
    prefetchScheduler.bind(zero);
    return () => prefetchScheduler.unbind(zero);
  }, [zero]);

  useEffect(() => {
    if (idle) prefetchScheduler.openStartupGate(zero);
  }, [idle, zero]);

  useEffect(() => subscribeRouteSnapshot(notePrefetchNavigation), []);

  return idle ? <StartupPrefetches /> : null;
};
