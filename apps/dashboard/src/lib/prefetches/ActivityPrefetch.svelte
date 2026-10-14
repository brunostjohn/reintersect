<script lang="ts">
  import { IsPhone } from "@reintersect/ui";
  import { getInitialActivityNeedsYouQuery } from "@reintersect/zero";
  import { activityEntryOf } from "$lib/components/activity/activityEntry";
  import { useZeroQuery } from "$lib/components/zero";
  import { useActivityEntryPrefetch } from "$lib/prefetches/useActivityEntryPrefetch.svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  const isPhone = new IsPhone();
  const needsYou = useZeroQuery(() => getInitialActivityNeedsYouQuery(), {
    ttl: INTENT_PREFETCH_TTL,
  });
  const first = $derived(isPhone.current || needsYou.stale ? undefined : needsYou.current?.[0]);

  useActivityEntryPrefetch(() => ({
    entry: first === undefined ? undefined : activityEntryOf(first),
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>
