<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { Snippet } from "svelte";
  import { ConnectProviderDialog } from "$lib/components/ui/settings/parts/agents/connect";
  import AgentMenu from "./AgentMenu.svelte";
  import { AgentSelection } from "./agentSelection.svelte";

  interface Props {
    selected: ConversationType;
    onChange: (kind: ConversationType) => void;
    menu?: Snippet<[AgentSelection]>;
    showChevron?: boolean;
  }

  const { selected, onChange, menu, showChevron = false }: Props = $props();

  const agents = new AgentSelection(() => onChange);
</script>

{#if menu}
  {@render menu(agents)}
{:else}
  <AgentMenu
    {selected}
    availability={agents.availability}
    onSelect={agents.select}
    onConnect={agents.connect}
    {showChevron}
  />
{/if}

<ConnectProviderDialog provider={agents.connectProvider} bind:open={agents.connectOpen} />
