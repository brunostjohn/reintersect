import {
  AGENT_CONVERSATION_FILTER_COUNT_LIMIT,
  getAgentConversationsFilterCountQuery,
} from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

const clampedCount = (length: number | undefined) => {
  if (!length) return undefined;
  if (length >= AGENT_CONVERSATION_FILTER_COUNT_LIMIT) return "99+";

  return String(length);
};

class FilterCounts {
  readonly #running = useZeroQuery(() => getAgentConversationsFilterCountQuery("running"));
  readonly #failed = useZeroQuery(() => getAgentConversationsFilterCountQuery("failed"));
  readonly #sharedWithMe = useZeroQuery(() =>
    getAgentConversationsFilterCountQuery("sharedWithMe"),
  );
  readonly #sharedByMe = useZeroQuery(() => getAgentConversationsFilterCountQuery("sharedByMe"));

  get running() {
    return clampedCount(this.#running.current?.length);
  }

  get failed() {
    return clampedCount(this.#failed.current?.length);
  }

  get sharedWithMe() {
    return clampedCount(this.#sharedWithMe.current?.length);
  }

  get sharedByMe() {
    return clampedCount(this.#sharedByMe.current?.length);
  }
}

export const useFilterCounts = () => new FilterCounts();
