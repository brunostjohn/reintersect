import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";

export const useDiscordConnectFlag = () =>
  useFeatureFlag(
    () => "discord-connect",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
