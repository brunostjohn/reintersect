import { useFeatureFlagResult } from "posthog-react-native";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";

const flagOn = (flag: ReturnType<typeof useFeatureFlagResult>) =>
  dev || (flag?.variant ?? flag?.enabled) === true;

export const useChatImportFlags = () => {
  const slack = flagOn(useFeatureFlagResult("slack-import", posthog));
  const discord = flagOn(useFeatureFlagResult("discord-import", posthog));

  return { any: slack || discord, discord, slack };
};
