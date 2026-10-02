<script lang="ts">
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import HarnessChainStory from "./HarnessChainStory.svelte";

  interface Props {
    parts: ReadonlyArray<unknown>;
    live?: boolean;
  }

  const { parts, live = true }: Props = $props();

  setIsPhoneContext();
</script>

<Tooltip.Provider>
  <HarnessChainStory {parts} active={live} />
</Tooltip.Provider>
