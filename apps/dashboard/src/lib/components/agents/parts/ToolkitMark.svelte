<script lang="ts">
  import type { IntegrationInstalledConnector } from "$lib/components/editor/adapters/types";
  import ServerIcon from "@lucide/svelte/icons/server";
  import { AppLogo } from "$lib/components/apps";
  import { ToolkitPresentationIcon } from "$lib/components/connections";

  interface Props {
    toolkit: string;
    name: string;
    connector: IntegrationInstalledConnector | undefined;
  }

  const { toolkit, name, connector }: Props = $props();
</script>

{#if connector?.app?.iconAssetId}
  <AppLogo
    appId={connector.app.appId}
    name={connector.name}
    iconAssetId={connector.app.iconAssetId}
    iconTransformedAt={connector.app.iconTransformedAt}
    class="size-4"
  />
{:else if connector}
  <span class="text-muted-foreground inline-flex size-4 shrink-0 items-center justify-center">
    <ServerIcon class="size-3.5" aria-hidden="true" />
  </span>
{:else}
  <ToolkitPresentationIcon slug={toolkit} {name} size="sm" />
{/if}
