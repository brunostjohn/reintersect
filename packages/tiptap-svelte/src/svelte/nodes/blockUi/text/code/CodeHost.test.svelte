<script lang="ts">
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { setIsPhoneContext } from "@reintersect/ui/isMobile";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";

  interface Props {
    tree: unknown;
  }

  const { tree }: Props = $props();

  setIsPhoneContext();
</script>

<Tooltip.Provider>
  <BlockUiStoryHarness {tree} />
</Tooltip.Provider>
