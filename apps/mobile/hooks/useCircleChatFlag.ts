import { CIRCLE_CHAT_FLAG } from "@reintersect/effect/schema";
import { useFeatureFlagResult } from "posthog-react-native";
import { useEffect, useState } from "react";
import { dev } from "@/lib/constants";
import { useCachedFlag } from "@/lib/flagCache";
import { posthog, posthogConfigured } from "@/lib/posthog";

const APP_STARTUP_TIMEOUT_MS = 8000;

const flagsKnown = () => posthog.getFeatureFlags() !== undefined;

export const useCircleChatFlag = () => {
  const flag = useFeatureFlagResult(CIRCLE_CHAT_FLAG, posthog);
  const [flagsLoaded, setFlagsLoaded] = useState(flagsKnown);
  const [timedOut, setTimedOut] = useState(false);
  const resolved = dev || !posthogConfigured || flagsLoaded || flag !== undefined;
  const enabled = dev || (posthogConfigured && (flag?.variant ?? flag?.enabled) === true);
  const settled = useCachedFlag({ name: "circle-chat", live: resolved ? enabled : undefined });

  useEffect(() => posthog.onFeatureFlags(() => setFlagsLoaded(true)), []);

  useEffect(() => {
    if (settled !== undefined) return;
    const timer = setTimeout(() => setTimedOut(true), APP_STARTUP_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [settled]);

  if (dev) return true;
  if (settled !== undefined) return settled;

  return timedOut ? false : undefined;
};

export const useCircleChatEnabled = () => useCircleChatFlag() === true;
