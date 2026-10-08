import { useFeatureFlagResult } from "posthog-react-native";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";

export const useAgentMemoryFlag = () => {
  const flag = useFeatureFlagResult("agent-memory", posthog);
  return {
    enabled: dev || (flag?.variant ?? flag?.enabled) === true,
    resolved: dev || flag !== undefined,
  };
};
