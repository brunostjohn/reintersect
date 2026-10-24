import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import { useFeatureFlagResult } from "posthog-react-native";
import { useEffect, useState } from "react";
import { dev } from "@/lib/constants";
import { posthog, posthogConfigured } from "@/lib/posthog";

const flagsKnown = () => posthog.getFeatureFlags() !== undefined;

export const useCircleAgentFlag = () => {
  const flag = useFeatureFlagResult(CIRCLE_AGENT_FLAG, posthog);
  const [flagsLoaded, setFlagsLoaded] = useState(flagsKnown);

  useEffect(() => posthog.onFeatureFlags(() => setFlagsLoaded(true)), []);

  return {
    enabled: dev || (flag?.variant ?? flag?.enabled) === true,
    resolved: dev || !posthogConfigured || flagsLoaded || flag !== undefined,
  };
};
