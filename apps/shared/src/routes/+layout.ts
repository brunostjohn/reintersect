import type { LayoutLoad } from "./$types";
import { QueryClient } from "@tanstack/svelte-query";
import { browser } from "$app/environment";

export const load: LayoutLoad = () => ({
  queryClient: new QueryClient({ defaultOptions: { queries: { enabled: browser } } }),
});
