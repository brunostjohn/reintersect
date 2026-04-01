<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import PastDue from "$lib/components/ui/sidebar/warnings/PastDue.svelte";
  import ZeroClosed from "$lib/components/ui/sidebar/warnings/ZeroClosed.svelte";
  import ZeroError from "$lib/components/ui/sidebar/warnings/ZeroError.svelte";
  import ZeroOffline from "$lib/components/ui/sidebar/warnings/ZeroOffline.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";

  const z = useZero();

  const subscriptionsQuery = useZeroQuery(() => queries.orgs.subscriptions());
</script>

{#if z.closed}
  <ZeroClosed />
{:else if z.errored}
  <ZeroError />
{:else if z.disconnected}
  <ZeroOffline />
{:else if subscriptionsQuery.current?.status === "past_due"}
  <PastDue />
{/if}
