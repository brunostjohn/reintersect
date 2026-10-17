import type { CircleChatConversationSource } from "@/lib/analytics";
import { useZero } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { useCallback } from "react";
import { captureMobileEvent } from "@/lib/analytics";
import { rememberConversationCircle } from "@/lib/routeSeeds";

export const useOpenCircleConversation = (teamId: string) => {
  const router = useRouter();
  const zero = useZero();

  return useCallback(
    (postId: string, from: CircleChatConversationSource) => {
      const team = zero.materialize(queries.circles.byId({ circleId: teamId }));

      if (team.data !== undefined) rememberConversationCircle(postId, team.data);
      team.destroy();
      captureMobileEvent("circle_chat_conversation_opened", { target_circle_id: teamId, from });
      router.push({ pathname: "/conversation/[id]", params: { id: postId, from } });
    },
    [router, teamId, zero],
  );
};
