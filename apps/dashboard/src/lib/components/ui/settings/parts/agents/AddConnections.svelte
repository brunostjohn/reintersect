<script lang="ts">
  import type { ModelConnectOwner } from "@reintersect/backend/client";
  import type { ModelProvider as ModelProviderType } from "@reintersect/database";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { ModelProvider } from "@reintersect/database/browser";
  import { DropdownContextMenu } from "@reintersect/ui";
  import AddConnection from "./AddConnection.svelte";
  import { ConnectProviderDialog } from "./connect";
  import ListActionButton from "./ListActionButton.svelte";

  interface Props {
    hasAnyProvidersConnected: boolean;
    owner?: ModelConnectOwner;
    disabled?: boolean;
  }

  const { hasAnyProvidersConnected, owner = "personal", disabled = false }: Props = $props();

  const ALL_POSSIBLE_PROVIDERS = Object.values(ModelProvider);

  const label = $derived(
    owner === "workspace" ? m.settings_agents_pool_add() : m.settings_agents_providers_add(),
  );

  let addConnectionDialogsOpen = $state<Record<ModelProviderType, boolean>>({
    AnthropicClaudeCode: false,
    OpenAICodex: false,
  });
</script>

{#each ALL_POSSIBLE_PROVIDERS as provider (provider)}
  <ConnectProviderDialog {provider} {owner} bind:open={addConnectionDialogsOpen[provider]} />
{/each}

{#if hasAnyProvidersConnected}
  <div class="border-t border-border/70"></div>
{/if}
<DropdownContextMenu.Root>
  <DropdownContextMenu.Area {disabled}>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <ListActionButton {...props} {disabled} icon={Plus} {label} opensMenu />
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content dropdownSide="left" mobileAccessibleLabel={label}>
    {#each ALL_POSSIBLE_PROVIDERS as provider (provider)}
      <AddConnection {provider} onSelect={() => (addConnectionDialogsOpen[provider] = true)} />
    {/each}
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
