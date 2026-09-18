<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import Actions from "./Actions.svelte";

  const props: ComponentProps<typeof Actions> = $props();
</script>

<Tooltip.Provider>
  <Actions {...props} />
</Tooltip.Provider>
