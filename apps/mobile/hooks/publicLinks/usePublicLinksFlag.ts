import { useFeatureFlagResult } from "posthog-react-native";
import { dev } from "@/lib/constants";
import { posthog, posthogConfigured } from "@/lib/posthog";

export const PUBLIC_LINKS_FLAG = "public-links";

export const usePublicLinksFlag = () => {
  const flag = useFeatureFlagResult(PUBLIC_LINKS_FLAG, posthog);

  return {
    enabled: dev || (flag?.variant ?? flag?.enabled) === true,
    resolved: dev || !posthogConfigured || flag !== undefined,
  };
};
