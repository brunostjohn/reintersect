<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { ModelDetails } from "@reintersect/effect/schema";
  import type { CircleAgentModelChoice } from "./circleAgentModels";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import CircleAgentModelPicker from "./CircleAgentModelPicker.svelte";
  import { ConnectProviderDialog } from "./connect";
  import ProviderIcon from "./ProviderIcon.svelte";
  import { providerDisplayName } from "./providerRow";

  interface Props {
    provider: ModelProvider;
    models: readonly ModelDetails[];
    stored: CircleAgentModelChoice | undefined;
    pending: boolean;
    onChange: (choice: CircleAgentModelChoice) => void;
    onClear: () => void;
  }

  const { provider, models, stored, pending, onChange, onClear }: Props = $props();

  let connectOpen = $state(false);

  const name = $derived(providerDisplayName(provider));
  const connected = $derived(models.length > 0);
  const description = $derived.by(() => {
    if (connected && stored !== undefined) {
      return m.settings_agents_circle_agent_model_workspace_provider_set({ provider: name });
    }
    if (connected) return m.settings_agents_circle_agent_model_workspace_provider_unset();
    if (stored !== undefined) {
      return m.settings_agents_circle_agent_model_workspace_provider_stored({
        model: stored.modelId,
        provider: name,
      });
    }

    return m.settings_agents_circle_agent_model_workspace_provider_connect({ provider: name });
  });
</script>

<div class="flex flex-col gap-3 px-4 py-4 @md:flex-row @md:items-center sm:px-5">
  <div class="flex min-w-0 flex-1 items-start gap-3.5">
    <ProviderIcon {provider} class="mt-0.5" />
    <span class="min-w-0 flex-1">
      <span class="block text-sm font-medium">{name}</span>
      <span class="mt-px block text-[13px] text-muted-foreground">{description}</span>
    </span>
  </div>
  <div class="flex min-w-0 items-center gap-1 pl-7.5 @md:pl-0">
    {#if connected}
      <CircleAgentModelPicker {models} choice={stored} disabled={pending} {onChange} />
    {:else}
      <Button
        variant="outline"
        size="sm"
        aria-label={m.settings_agents_connect_title({ provider: name })}
        onclick={() => (connectOpen = true)}
      >
        {m.common_actions_connect()}
      </Button>
    {/if}
    {#if stored !== undefined}
      <Button
        variant="ghost"
        size="sm"
        class="shrink-0 text-muted-foreground"
        disabled={pending}
        aria-label={m.settings_agents_circle_agent_model_workspace_clear_label({ provider: name })}
        onclick={onClear}
      >
        {m.common_actions_clear()}
      </Button>
    {/if}
  </div>
</div>

<ConnectProviderDialog {provider} bind:open={connectOpen} />
