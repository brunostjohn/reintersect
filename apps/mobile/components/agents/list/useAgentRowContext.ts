import type { AgentListConversation, AgentRowContext } from "./types";
import { Array, Option } from "effect";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { useNow } from "@/components/calls/useNow";
import { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { useMe } from "@/hooks/useMe";
import { agentConversationPrefetchJob } from "@/lib/prefetch/destinations/agentConversation";
import { usePrefetchIntent } from "@/lib/prefetch/usePrefetch";

const MINUTE_MS = 60_000;

export const useAgentRowContext = () => {
  const { me } = useMe();
  const favourites = useFavouriteActions();
  const now = useNow(MINUTE_MS);
  const intent = usePrefetchIntent();
  const latestFavourites = useRef(favourites);
  const savedIds = useMemo(
    () =>
      new Set(
        Array.filterMap(favourites.rows, ({ memberAgentConversationId }) =>
          Option.fromNullable(memberAgentConversationId),
        ),
      ),
    [favourites.rows],
  );

  useLayoutEffect(() => {
    latestFavourites.current = favourites;
  });

  const toggleFavourite = useCallback(
    (conversationId: string) =>
      latestFavourites.current.toggle({ _tag: "conversation", conversationId }),
    [],
  );
  const prefetch = useCallback(
    ({ id, conversationType }: AgentListConversation) =>
      intent(agentConversationPrefetchJob({ conversationId: id, conversationType })),
    [intent],
  );
  const myMemberId = me?.id;
  const favouritesReady = favourites.ready;
  const context = useMemo<AgentRowContext>(
    () => ({ now, myMemberId, favouritesReady, toggleFavourite, prefetch }),
    [now, myMemberId, favouritesReady, toggleFavourite, prefetch],
  );

  return { context, savedIds };
};
