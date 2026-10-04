<script lang="ts">
  import type { MetaChipSize } from "@reintersect/connect-svelte/metaChip";
  import type { ActorIdentity } from "$lib/identity/actorIdentity";
  import AppChip from "@reintersect/connect-svelte/components/AppChip";
  import AgentChip from "./AgentChip.svelte";

  interface Props {
    identity: ActorIdentity;
    size?: MetaChipSize;
  }

  const { identity, size = "inline" }: Props = $props();
</script>

{#if identity.kind === "app"}
  <AppChip {size} />
{:else if identity.kind === "agent"}
  <AgentChip {size} />
{/if}
