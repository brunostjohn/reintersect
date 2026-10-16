<script lang="ts">
  import type { IntegrationReferenceTreeProps } from "./types";
  import BlockUiTree from "#svelte/nodes/integrationBlock/BlockUiTree.svelte";

  const { block, fallback }: IntegrationReferenceTreeProps = $props();
</script>

<BlockUiTree tree={block} standalone {fallback} />
