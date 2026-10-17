import { m } from "@reintersect/copy/messages";
import { useFeatureFlagResult } from "posthog-react-native";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";

const DISCORD_CONNECT_FLAG = "discord-connect";

const useDiscordConnectEnabled = () => {
  const flag = useFeatureFlagResult(DISCORD_CONNECT_FLAG, posthog);

  return dev || (flag?.variant ?? flag?.enabled) === true;
};

export const useNewCircleCopy = (external: boolean) => {
  const discord = useDiscordConnectEnabled();

  if (!external) {
    return {
      title: m.mobile_circle_new_new_circle(),
      description: m.sidebar_circles_create_description(),
      namePlaceholder: m.sidebar_circles_form_name_placeholder(),
    };
  }

  return {
    title: m.connect_sidebar_create_external_title(),
    description: discord
      ? m.connect_sidebar_create_external_description_discord()
      : m.connect_sidebar_create_external_description(),
    namePlaceholder: m.connect_sidebar_create_external_name_placeholder(),
  };
};
