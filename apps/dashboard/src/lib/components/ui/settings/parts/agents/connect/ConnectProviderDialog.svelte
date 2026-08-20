<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import { ResponsiveDialog } from "@reintersect/ui";
  import ProviderDisplayName from "$lib/components/ui/settings/parts/agents/ProviderDisplayName.svelte";
  import ProviderIcon from "$lib/components/ui/settings/parts/agents/ProviderIcon.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import ConnectSteps from "./ConnectSteps.svelte";

  interface Props {
    provider: ModelProvider;
    open?: boolean;
  }

  let { provider, open = $bindable(false) }: Props = $props();

  const agentNoun = useAgentNoun();
</script>

<ResponsiveDialog.Root bind:open drawerRepositionInputs={false}>
  <ResponsiveDialog.Content class="sm:max-w-md" drawerClass="max-h-[92dvh] overflow-y-auto">
    <ResponsiveDialog.Header>
      <div class="flex items-center gap-3">
        <div
          class="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/40"
          aria-hidden="true"
        >
          <ProviderIcon {provider} class="size-4 text-foreground" />
        </div>
        <div class="min-w-0 space-y-0.5 text-left">
          <ResponsiveDialog.Title class="text-base">
            Connect <ProviderDisplayName {provider} textOnly />
          </ResponsiveDialog.Title>
          <ResponsiveDialog.Description class="text-[13px]">
            Use your own <ProviderDisplayName {provider} textOnly /> subscription for
            {agentNoun.lower}
            runs.
          </ResponsiveDialog.Description>
        </div>
      </div>
    </ResponsiveDialog.Header>
    <div class="max-md:px-4 max-md:pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <ConnectSteps {provider} onConnected={() => (open = false)} />
    </div>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
