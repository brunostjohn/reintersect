import type { ReintersectMentionOptions } from "$lib/mentions/reintersectMention.svelte";
import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";

export interface CircleChatReintersectOptions {
  readonly teamId: () => string;
  readonly pane: boolean;
}

export const useCircleChatReintersect = ({ teamId, pane }: CircleChatReintersectOptions) => {
  const connection = useCircleConnection(teamId);

  return {
    surface: pane ? "circle_chat_pane" : "circle_chat",
    hidden: () => !connection.complete || connection.identity?.live === true,
    resolved: () => connection.complete,
  } satisfies ReintersectMentionOptions;
};
