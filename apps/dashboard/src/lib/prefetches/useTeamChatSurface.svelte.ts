import type { TTL } from "@reintersect/database/zero";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { queries } from "@reintersect/zero";
import { circleChatSurfaceState } from "$lib/components/circleChat/shell/circleViews";
import { useZeroQuery } from "$lib/components/zero";
import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";

interface TeamChatSurfaceOptions {
  readonly teamId: string | undefined;
  readonly ttl?: TTL;
}

export const useTeamChatSurface = (getOptions: () => TeamChatSurfaceOptions) => {
  const flag = useCircleChatFlag();
  const options = $derived(getOptions());
  const chatTeamId = $derived(flag.flagValue === true ? options.teamId : undefined);
  const membership = useZeroQuery(
    () =>
      chatTeamId === undefined ? undefined : queries.circleChat.membership({ teamId: chatTeamId }),
    () => ({ ttl: options.ttl }),
  );
  const settled = $derived(
    !membership.stale && (membership.complete || membership.error !== undefined),
  );
  const state = $derived.by(() => {
    if (options.teamId === undefined) return "pending";
    if (chatTeamId === undefined) return "legacy";

    const team = membership.current?.team;
    const circle =
      team === undefined || team.id !== chatTeamId
        ? undefined
        : { kind: team.kind, external: team.external, chatCapable: isChatCapableCircle(team) };

    return circleChatSurfaceState({ flag: true, circle, settled });
  });

  return {
    get state() {
      return state;
    },
  };
};
