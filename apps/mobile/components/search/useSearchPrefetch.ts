import type { SearchConversationTarget, SearchListItem } from "@/components/search/types";
import type { SearchPrefetchLookup } from "./searchPrefetch";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useCallback, useLayoutEffect, useRef } from "react";
import { useCircleChatEnabled } from "@/hooks/useCircleChatFlag";
import { agentConversationPrefetchJob } from "@/lib/prefetch/destinations/agentConversation";
import { usePrefetchIntent, useVisiblePrefetch } from "@/lib/prefetch/usePrefetch";
import { searchConversationJob, searchItemPrefetchJob } from "./searchPrefetch";

export const useSearchPrefetch = () => {
  const intent = usePrefetchIntent();
  const chatEnabled = useCircleChatEnabled();
  const [memberships] = useQuery(queries.circles.myCircles());
  const lookup: SearchPrefetchLookup = { chatEnabled, memberships };
  const latest = useRef(lookup);

  useLayoutEffect(() => {
    latest.current = lookup;
  });

  const preloadConversation = useCallback(
    (target: SearchConversationTarget) =>
      intent(searchConversationJob(target, { lookup: latest.current, priority: "intent" })),
    [intent],
  );

  const preloadAgent = useCallback(
    (conversationId: string) => intent(agentConversationPrefetchJob({ conversationId })),
    [intent],
  );

  const visible = useVisiblePrefetch((item: SearchListItem) =>
    searchItemPrefetchJob(item, { lookup: latest.current, priority: "visible" }),
  );

  return { memberships, preloadConversation, preloadAgent, visible };
};

export type SearchPrefetch = ReturnType<typeof useSearchPrefetch>;
