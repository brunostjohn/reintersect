import { useFeatureFlagResult } from "posthog-react-native";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";

export const CALLS_FLAG = "calls";

export const useCallsEnabled = () => {
  const flag = useFeatureFlagResult(CALLS_FLAG, posthog);

  return dev || (flag?.variant ?? flag?.enabled) === true;
};
