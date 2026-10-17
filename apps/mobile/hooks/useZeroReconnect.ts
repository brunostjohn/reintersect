import { useConnectionState, useZero } from "@reintersect/database/zero/react";
import { addNetworkStateListener } from "expo-network";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { reconnectDelay } from "./zeroReconnectDelay";

export const useZeroReconnect = () => {
  const zero = useZero();
  const state = useConnectionState();
  const attempts = useRef(0);

  useEffect(() => {
    if (state.name === "connected") attempts.current = 0;
    if (state.name !== "error") return;

    const timer = setTimeout(
      () => void zero.connection.connect(),
      reconnectDelay(attempts.current, Math.random()),
    );
    attempts.current += 1;

    return () => clearTimeout(timer);
  }, [state, zero]);

  useEffect(() => {
    const resume = () => {
      attempts.current = 0;
      void zero.connection.connect();
    };
    const foreground = AppState.addEventListener("change", (next) => {
      if (next === "active") resume();
    });
    const network = addNetworkStateListener(({ isConnected, isInternetReachable }) => {
      if (isConnected === true && isInternetReachable !== false) resume();
    });

    return () => {
      foreground.remove();
      network.remove();
    };
  }, [zero]);
};
