import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

export const useSubscriptionGap = (enabled: () => boolean) => {
  const query = useZeroQuery(() => (enabled() ? queries.modelPool.status() : undefined));

  const usable = $derived(
    query.current?.claudeUsable === true || query.current?.codexUsable === true,
  );
  const settled = $derived(
    !query.stale && (query.complete || query.error !== undefined || query.current !== undefined),
  );
  const missing = $derived(settled && query.error === undefined && !usable);

  return {
    get settled() {
      return settled;
    },
    get missing() {
      return missing;
    },
  };
};
