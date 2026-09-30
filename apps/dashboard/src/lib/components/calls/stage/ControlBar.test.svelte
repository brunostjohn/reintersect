<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import ControlBar from "./ControlBar.svelte";

  const props: ComponentProps<typeof ControlBar> = $props();
</script>

<Tooltip.Provider>
  <ControlBar {...props} />
</Tooltip.Provider>
