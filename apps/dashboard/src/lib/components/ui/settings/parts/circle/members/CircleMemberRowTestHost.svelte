<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import CircleMemberRow from "./CircleMemberRow.svelte";

  const props: ComponentProps<typeof CircleMemberRow> = $props();
</script>

<Tooltip.Provider><CircleMemberRow {...props} /></Tooltip.Provider>
