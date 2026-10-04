import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";

export const useDiscordImportFlag = () =>
  useFeatureFlag(
    () => "discord-import",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
