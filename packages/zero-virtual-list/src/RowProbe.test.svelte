<script lang="ts">
  import { getContext } from "svelte";

  const hover = getContext("zero-virtual-scroll-hover");
  const upgrades = getContext("zero-virtual-row-upgrades");
  const visibility = getContext("zero-virtual-row-visibility");
</script>

<span
  data-testid="context-probe"
  data-hover={hover !== undefined}
  data-upgrades={upgrades !== undefined}
  data-visibility={visibility !== undefined}
></span>
