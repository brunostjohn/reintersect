<script lang="ts">
  import type { ConversationPinsState } from "$lib/components/agents/pins";
  import type { PinnedRowDnd } from "$lib/dnd/pinnedRowDnd.svelte";
  import { createRowMotion } from "$lib/dnd/rowMotion.svelte";
  import AgentItem from "./AgentItem.svelte";

  type PinnedConversation = ConversationPinsState["rows"][number]["conversation"];

  interface Props {
    dnd: PinnedRowDnd<PinnedConversation>;
  }

  const { dnd }: Props = $props();

  const ROW_CLASS =
    "transition-opacity [&.drop-after]:after:content-none [&.drop-before]:before:content-none data-[drag-source]:opacity-40";

  const motion = createRowMotion(() => dnd.orderedRows.map(({ id }) => id));
</script>

{#each dnd.orderedRows as row (row.id)}
  <AgentItem
    agent={row.signal}
    pinned
    class={ROW_CLASS}
    data-pinned-agent=""
    data-drag-source={dnd.isDragSource(row.id) ? "" : undefined}
    {@attach dnd.source(() => row)}
    {@attach dnd.target(() => row)}
    {@attach motion.track(() => row.id)}
  />
{/each}
