<script lang="ts">
  import type { useTextReactionAnchors } from "./useTextReactionAnchors.svelte.ts";
  import TextReactionMarker from "./TextReactionMarker.svelte";

  interface Props {
    anchors: ReturnType<typeof useTextReactionAnchors>;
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
