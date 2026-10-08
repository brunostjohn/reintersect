import { useFeatureFlagResult } from "posthog-react-native";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";

export const AGENT_HARNESSES_FLAG = "agent-harnesses";

export const useAgentHarnessesFlag = () => {
  const flag = useFeatureFlagResult(AGENT_HARNESSES_FLAG, posthog);

  return dev || (flag?.variant ?? flag?.enabled) === true;
};
