import { useConnectionState } from "@reintersect/database/zero/react";
import { useEffect, useState } from "react";

const OFFLINE_GRACE_MS = 4000;

interface ZeroConnection {
  online: boolean;
  offline: boolean;
}

export const useZeroConnection = (): ZeroConnection => {
  const state = useConnectionState();
  const online = state.name === "connected";
  const initializing = state.name === "initializing";

  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (online || initializing) {
      setOffline(false);
      return;
    }
    const timer = setTimeout(() => setOffline(true), OFFLINE_GRACE_MS);
    return () => clearTimeout(timer);
  }, [initializing, online]);

  return { offline, online };
};
