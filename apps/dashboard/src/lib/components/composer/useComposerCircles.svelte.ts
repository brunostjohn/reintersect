import { withoutReadOnlyCopies } from "@reintersect/connect-svelte/connectIdentity";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";
import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
import { useActiveCircle } from "$lib/stores/activeCircle.svelte";
import { composerCircleChoices, conversationsCircleId } from "./composerCircles";

export const useComposerCircleChoices = () => {
  const chatFlag = useCircleChatFlag();
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  const connectedQuery = useZeroQuery(() => queries.connect.mine());
  const choices = $derived(
    composerCircleChoices({
      circles: withoutReadOnlyCopies(circlesQuery.current ?? [], connectedQuery.current ?? []),
      connected: connectedQuery.current ?? [],
      chatFlag: chatFlag.flagValue,
    }),
  );
  const settled = $derived(circlesQuery.complete && connectedQuery.complete);

  return {
    get circles() {
      return choices.circles;
    },
    get chatCircleIds() {
      return choices.chatCircleIds;
    },
    get settled() {
      return settled;
    },
    get chatFlag() {
      return chatFlag.flagValue;
    },
  };
};

export const useActiveConversationsCircle = () => {
  const activeCircle = useActiveCircle();
  const choices = useComposerCircleChoices();
  const circleId = $derived(
    conversationsCircleId({
      circleId: activeCircle.circleId,
      circles: choices.circles,
      chatFlag: choices.chatFlag,
    }),
  );

  return {
    get circleId() {
      return circleId;
    },
  };
};
