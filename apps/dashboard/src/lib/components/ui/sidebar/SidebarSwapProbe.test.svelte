<script lang="ts">
  import { useSettingsSidebarArm, useSidebarSwap } from "./sidebarSwapContext.svelte";

  interface Props {
    armed: boolean;
  }

  const { armed }: Props = $props();

  const swap = useSidebarSwap();

  useSettingsSidebarArm(() => armed);
</script>

<output
  data-testid="sidebar-swap-probe"
  data-app-hidden={swap?.appHidden ? "" : undefined}
  data-app-still={swap?.appStill ? "" : undefined}
  data-app-departure={swap?.appDeparture?.pathname}
></output>
