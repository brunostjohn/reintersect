<script lang="ts">
  import type { ActorIdentity } from "$lib/identity/actorIdentity";
  import AgentChip from "./AgentChip.svelte";
  import AppChip from "./AppChip.svelte";

  interface Props {
    identity: ActorIdentity;
  }

  const { identity }: Props = $props();
</script>

{#if identity.kind === "app"}
  <AppChip />
{:else if identity.kind === "agent"}
  <AgentChip />
{/if}
