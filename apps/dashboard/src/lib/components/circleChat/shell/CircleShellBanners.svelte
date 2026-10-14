<script lang="ts">
  import type { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import { replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import ConnectedReadOnlyBanner from "$lib/components/connect/ConnectedReadOnlyBanner.svelte";
  import ConnectedWelcomeBanner from "$lib/components/connect/ConnectedWelcomeBanner.svelte";
  import ConnectReconnectBanner from "$lib/components/connect/ConnectReconnectBanner.svelte";
  import ConversionTransitionBanner from "$lib/components/connect/ConversionTransitionBanner.svelte";
  import {
    hasConnectedWelcome,
    withoutConnectedWelcome,
  } from "$lib/components/connect/connectedLanding";

  interface Props {
    teamId: string;
    connection: ReturnType<typeof connectIdentity> | undefined;
  }

  const { teamId, connection }: Props = $props();

  const BANNER_CLASS = "mx-3 mt-3 shrink-0";

  let dismissedWelcomeHref = $state<string>();
  const counterpart = $derived(connection?.counterpart);
  const welcomed = $derived(
    hasConnectedWelcome(page.url) && page.url.href !== dismissedWelcomeHref,
  );

  const dismissWelcome = () => {
    dismissedWelcomeHref = page.url.href;
    replaceState(withoutConnectedWelcome(page.url), page.state);
  };
</script>

{#if counterpart && connection?.readOnly}
  <ConnectedReadOnlyBanner
    workspace={counterpart.displayName}
    since={connection.readOnlySince}
    ownPeerId={connection.ownPeerId}
    peers={connection.peers}
    class={BANNER_CLASS}
  />
{:else if counterpart && connection?.live && welcomed}
  <ConnectedWelcomeBanner
    workspace={counterpart.displayName}
    ondismiss={dismissWelcome}
    class={BANNER_CLASS}
  />
{/if}

<ConversionTransitionBanner {teamId} class={BANNER_CLASS} />

<ConnectReconnectBanner {teamId} class={BANNER_CLASS} />
