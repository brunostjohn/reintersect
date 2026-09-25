<script lang="ts">
  import type { ModelProvider as ModelProviderType } from "@reintersect/database";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { ModelProvider } from "@reintersect/database/browser";
  import { Dropdown } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import AddConnection from "./AddConnection.svelte";
  import { ConnectProviderDialog } from "./connect";

  interface Props {
    hasAnyProvidersConnected: boolean;
  }

  const { hasAnyProvidersConnected }: Props = $props();

  const ALL_POSSIBLE_PROVIDERS = Object.values(ModelProvider);

  const providersQuery = useZeroQuery(() => queries.ai.modelProviders({}));
  const providersToExclude = $derived(
    (providersQuery.current ?? []).map(({ provider }) => provider),
  );

  let addConnectionDialogsOpen = $state<Record<ModelProviderType, boolean>>({
    AnthropicClaudeCode: false,
    OpenAICodex: false,
  });

  $effect(() => {
    for (const provider of providersToExclude) {
      if (addConnectionDialogsOpen[provider]) addConnectionDialogsOpen[provider] = false;
    }
  });

  const areAllPossibleProvidersConnected = $derived(
    ALL_POSSIBLE_PROVIDERS.every((provider) => providersToExclude.includes(provider)),
  );
</script>

{#each ALL_POSSIBLE_PROVIDERS as provider (provider)}
  <ConnectProviderDialog {provider} bind:open={addConnectionDialogsOpen[provider]} />
{/each}

{#if !areAllPossibleProvidersConnected}
  {#if hasAnyProvidersConnected}
    <div class="border-t border-border/70"></div>
  {/if}
  <Dropdown.Root>
    <Dropdown.Trigger>
      {#snippet child({props})}
        <button
          {...props}
          type="button"
          class="group w-full items-center justify-start flex gap-3.5 px-4 py-4 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5"
        >
          <Plus
            class="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
          />
          <span class="block text-sm font-medium">{m.settings_agents_providers_add()}</span>
          <ChevronRight
            class="size-4 shrink-0 text-muted-foreground/70 transition-colors group-hover:text-foreground group-focus-visible:text-foreground mr-1 ml-auto"
          />
        </button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content side="left">
      {#each ALL_POSSIBLE_PROVIDERS as provider (provider)}
        {#if !providersToExclude.includes(provider)}
          <AddConnection {provider} onSelect={() => (addConnectionDialogsOpen[provider] = true)} />
        {/if}
      {/each}
    </Dropdown.Content>
  </Dropdown.Root>
{/if}
