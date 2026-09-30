<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import { m } from "@reintersect/copy/messages";
  import { Dropdown } from "@reintersect/ui";
  import ProviderDisplayName from "./ProviderDisplayName.svelte";
  import ProviderIcon from "./ProviderIcon.svelte";
  import { providerDisplayName } from "./providerRow";

  interface Props {
    provider: ModelProvider;
    hasAccounts: boolean;
    onSelect: () => void;
  }

  const { provider, hasAccounts, onSelect }: Props = $props();
</script>

<Dropdown.Item {onSelect}>
  <ProviderIcon {provider} class="mr-2" />
  {#if hasAccounts}
    <span class="text-sm font-medium">
      {m.settings_agents_providers_add_another({ provider: providerDisplayName(provider) })}
    </span>
  {:else}
    <ProviderDisplayName {provider} />
  {/if}
</Dropdown.Item>
