import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";

export const useConnectFlag = () =>
  useFeatureFlag(
    () => "connect",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
