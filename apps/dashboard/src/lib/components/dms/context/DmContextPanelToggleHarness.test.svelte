<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import PanelToggleButton from "$lib/components/agents/panel/PanelToggleButton.svelte";
  import { useDmContextOpen } from "./dmContextOpen.svelte";

  const context = useDmContextOpen();
</script>

<Tooltip.Provider>
  <PanelToggleButton panel={context} data-dm-context-toggle="" />
</Tooltip.Provider>
