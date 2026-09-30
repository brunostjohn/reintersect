<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import CallCard from "./CallCard.svelte";

  const props: ComponentProps<typeof CallCard> = $props();
</script>

<Tooltip.Provider>
  <CallCard {...props} />
</Tooltip.Provider>
