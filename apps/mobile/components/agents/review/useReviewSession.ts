import type { ReviewTransport } from "@/lib/agents/review/types";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { ReviewSession } from "@/lib/agents/review/reviewSession";
import { LIVE_REVIEW_TRANSPORT } from "@/lib/agents/review/reviewTransport";

interface ReviewSessionHookOptions {
  readonly conversationId: string;
  readonly active: boolean;
  readonly transport?: ReviewTransport;
}

export const useReviewSession = ({
  conversationId,
  active,
  transport = LIVE_REVIEW_TRANSPORT,
}: ReviewSessionHookOptions) => {
  const session = useMemo(
    () => new ReviewSession({ conversationId, transport }),
    [conversationId, transport],
  );
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);

  useEffect(() => () => session.dispose(), [session]);
  useEffect(() => session.setActive(active), [session, active]);

  return { session, snapshot };
};
