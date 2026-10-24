<script lang="ts">
  import type { ModelConnectOwner } from "@reintersect/backend/client";
  import type { ModelProvider } from "@reintersect/database";
  import type { ConnectOutcome } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { Button, ResponsiveDialog } from "@reintersect/ui";
  import ProviderIcon from "$lib/components/ui/settings/parts/agents/ProviderIcon.svelte";
  import { providerDisplayName } from "$lib/components/ui/settings/parts/agents/providerRow";
  import { useAgentNoun } from "$lib/preferences";
  import AlreadyConnectedNotice from "./AlreadyConnectedNotice.svelte";
  import ConnectSteps from "./ConnectSteps.svelte";

  interface Props {
    provider?: ModelProvider;
    open: boolean;
    intent?: "add" | "reconnect";
    owner?: ModelConnectOwner;
  }

  let { provider, open = $bindable(), intent = "add", owner = "personal" }: Props = $props();

  const agentNoun = useAgentNoun();
  const providers = ["OpenAICodex", "AnthropicClaudeCode"] as const;
  let choice = $state<ModelProvider>();
  let alreadyConnected = $state(false);
  const selected = $derived(provider ?? choice);

  const handleConnected = (outcome: ConnectOutcome) => {
    if (intent === "add" && outcome === "Updated") {
      alreadyConnected = true;
      return;
    }

    open = false;
  };

  $effect(() => {
    if (open) return;

    choice = undefined;
    alreadyConnected = false;
  });
</script>

<ResponsiveDialog.Root bind:open drawerRepositionInputs={false}>
  <ResponsiveDialog.Content class="sm:max-w-md" drawerClass="max-h-[92dvh] overflow-y-auto">
    <ResponsiveDialog.Header>
      <div class="flex items-center gap-3">
        {#if selected}
          <div
            class="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/40"
            aria-hidden="true"
          >
            <ProviderIcon provider={selected} class="size-4 text-foreground" />
          </div>
        {/if}
        <div class="min-w-0 space-y-0.5 text-left">
          <ResponsiveDialog.Title class="text-base">
            {selected ? m.settings_agents_connect_title({ provider: providerDisplayName(selected) }) : m.agents_no_provider_connect_action()}
          </ResponsiveDialog.Title>
          <ResponsiveDialog.Description class="text-[13px]">
            {#if owner === "workspace"}
              {m.settings_agents_pool_add_hint()}
            {:else if selected}
              {m.settings_agents_connect_description({ provider: providerDisplayName(selected), noun: agentNoun.lower })}
            {:else}
              {m.agents_no_provider_body_none({ nounTitlePlural: agentNoun.titlePlural })}
            {/if}
          </ResponsiveDialog.Description>
        </div>
      </div>
    </ResponsiveDialog.Header>
    <div class="max-md:px-4 max-md:pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      {#if selected && alreadyConnected}
        <AlreadyConnectedNotice provider={selected} onDone={() => (open = false)} />
      {:else if selected}
        {#key selected}
          <ConnectSteps provider={selected} {owner} onConnected={handleConnected} />
        {/key}
        {#if provider === undefined}
          <Button variant="ghost" class="mt-4" onclick={() => (choice = undefined)}>
            {m.onboarding_plan_choose_different()}
          </Button>
        {/if}
      {:else}
        <div class="flex flex-col gap-2">
          {#each providers as option (option)}
            <Button
              variant="outline"
              class="h-auto justify-start gap-3 px-4 py-4"
              onclick={() => (choice = option)}
            >
              <span aria-hidden="true"><ProviderIcon provider={option} class="size-5" /></span>
              {providerDisplayName(option)}
            </Button>
          {/each}
        </div>
      {/if}
    </div>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
