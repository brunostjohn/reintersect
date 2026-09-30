import type { NavigationTarget } from "./types";
import { useOptionalMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";

export const useNavigationPrefetch = (getTarget: () => NavigationTarget | undefined) => {
  useOptionalMentionAdapter()?.prefetchNavigation?.(getTarget);
};
