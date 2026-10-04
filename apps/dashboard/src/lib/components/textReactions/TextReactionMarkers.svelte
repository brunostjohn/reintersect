<script lang="ts">
  import type { AnchoredReactionSurface } from "./anchoredReactionSurface.svelte.ts";
  import TextReactionMarker from "@reintersect/tiptap-svelte/components/TextReactionMarker";

  interface Props {
    anchors: AnchoredReactionSurface;
  }

  const { anchors }: Props = $props();
</script>

<div class="pointer-events-none absolute inset-0" {@attach anchors.markerLayer}>
  {#each anchors.markers as { group, position } (group.key)}
    <TextReactionMarker
      {group}
      {position}
      active={anchors.activeKey === group.key}
      onactivate={() => anchors.activateMarker(group.key)}
    />
  {/each}
</div>
