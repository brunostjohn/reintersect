import type { ReintersectMentionOptions } from "$lib/mentions/reintersectMention.svelte";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";

export const useDmReintersect = (partnerId: () => string) => {
  const auth = useAuthContext();
  const chatFlag = useCircleChatFlag();

  return {
    surface: "dm",
    hidden: () => chatFlag.flagValue !== true || partnerId() === auth.memberId,
    resolved: () => chatFlag.resolved,
  } satisfies ReintersectMentionOptions;
};
