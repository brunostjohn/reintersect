import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";

export const useSlackImportFlag = () =>
  useFeatureFlag(
    () => "slack-import",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
