import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";

export const usePublicLinksFlag = () =>
  useFeatureFlag(
    () => "public-links",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
