<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import PaneActions from "./PaneActions.svelte";

  const props: ComponentProps<typeof PaneActions> = $props();
</script>

<Tooltip.Provider>
  <PaneActions {...props} />
</Tooltip.Provider>
