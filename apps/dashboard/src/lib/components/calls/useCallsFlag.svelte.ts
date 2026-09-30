import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";

export const useCallsFlag = () =>
  useFeatureFlag(
    () => "calls",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
