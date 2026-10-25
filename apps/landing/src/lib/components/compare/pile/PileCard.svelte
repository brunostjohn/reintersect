<script lang="ts">
  import type { Snippet } from "svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";

  interface Props {
    item: string;
    index: number;
    children: Snippet;
  }

  const { item, index, children }: Props = $props();
</script>

<div class="compare-pile-item" data-item={item} style:--i={index}>
  <ReplicaRoot compact={false}> {@render children()} </ReplicaRoot>
</div>
