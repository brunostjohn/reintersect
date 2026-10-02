import { useFeatureFlag } from "./useFeatureFlag.svelte";

export const useAgentHarnessesFlag = () =>
  useFeatureFlag(
    () => "agent-harnesses",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
