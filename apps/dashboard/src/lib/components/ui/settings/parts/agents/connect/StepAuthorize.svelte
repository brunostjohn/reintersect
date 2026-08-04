<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { PasteSetupFlow } from "@reintersect/effect/schema";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import { Button } from "@reintersect/ui";
  import ProviderDisplayName from "$lib/components/ui/settings/parts/agents/ProviderDisplayName.svelte";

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
      We'll open <ProviderDisplayName {provider} textOnly /> in a new tab. Approve access, and it
      will send you to a page that won't load — that's expected, and its address is what you'll
      paste back here.
    {:else}
      We'll open <ProviderDisplayName {provider} textOnly /> in a new tab. Approve access, and it
      will show you a code to paste back here.
    {/if}
  </p>
  <Button class="w-full bg-brand-600 text-white shadow-sm hover:bg-brand-700" onclick={open}>
    <ExternalLink class="size-4" />
    Continue
  </Button>
</div>
