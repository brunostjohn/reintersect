<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { PasteSetupFlow } from "@reintersect/effect/schema";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { providerDisplayName } from "$lib/components/ui/settings/parts/agents/providerRow";

  interface Props {
    provider: ModelProvider;
    flow: PasteSetupFlow;
    onOpened: () => void;
  }

  const { provider, flow, onOpened }: Props = $props();

  const landsOnDeadPage = $derived(flow.callback === "DeadLoopback");

  const open = () => {
    window.open(flow.authoriseUrl, "_blank", "noopener,noreferrer");
    onOpened();
  };
</script>
<div class="space-y-4">
  <p class="text-sm text-muted-foreground">
    {#if landsOnDeadPage}
      {m.settings_agents_connect_authorize_dead_page({ provider: providerDisplayName(provider) })}
    {:else}
      {m.settings_agents_connect_authorize_code({ provider: providerDisplayName(provider) })}
    {/if}
  </p>
  <Button class="w-full bg-brand-600 text-white shadow-sm hover:bg-brand-700" onclick={open}>
    <ExternalLink class="size-4" />
    {m.common_actions_continue()}
  </Button>
</div>
