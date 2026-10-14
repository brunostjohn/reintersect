import type { SettingsRoutePrefetchOptions } from "./types";
import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";
import { settingsDestination } from "./settingsDestination";
import { useAdminSettingsPrefetch } from "./useAdminSettingsPrefetch.svelte";
import { useCircleSettingsPrefetch } from "./useCircleSettingsPrefetch.svelte";
import { useMemberSettingsPrefetch } from "./useMemberSettingsPrefetch.svelte";

export const useSettingsRoutePrefetch = (getOptions: () => SettingsRoutePrefetchOptions) => {
  const options = $derived(getOptions());
  const destination = $derived(options.href ? settingsDestination(options.href) : undefined);
  const ttl = $derived(options.ttl ?? INTENT_PREFETCH_TTL);

  useMemberSettingsPrefetch(() => ({
    page: destination?.kind === "member" ? destination.page : undefined,
    ttl,
  }));
  useAdminSettingsPrefetch(() => ({
    page: destination?.kind === "admin" ? destination.page : undefined,
    ttl,
  }));
  useCircleSettingsPrefetch(() => ({
    slug: destination?.kind === "circle" ? destination.slug : undefined,
    tab: destination?.kind === "circle" ? destination.tab : "overview",
    ttl,
  }));
};
