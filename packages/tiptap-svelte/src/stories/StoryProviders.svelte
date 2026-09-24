<script lang="ts">
  import type { Snippet } from "svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";

  const { children }: { children: Snippet } = $props();

  setIsPhoneContext();
</script>

<Tooltip.Provider> {@render children()} </Tooltip.Provider>
