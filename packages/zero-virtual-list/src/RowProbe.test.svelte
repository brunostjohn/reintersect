<script lang="ts">
  import type { RowUpgrades } from "./rowUpgrades.svelte";
  import { getContext } from "svelte";

  const hover = getContext("zero-virtual-scroll-hover");
  const upgrades = getContext<RowUpgrades | undefined>("zero-virtual-row-upgrades");
  const visibility = getContext("zero-virtual-row-visibility");

  let upgraded = $state(false);

  $effect(() =>
    upgrades?.request(() => {
      upgraded = true;
    }),
  );
</script>

<span
  data-testid="context-probe"
  data-hover={hover !== undefined}
  data-upgrades={upgrades !== undefined}
  data-upgraded={upgraded}
  data-visibility={visibility !== undefined}
></span>
