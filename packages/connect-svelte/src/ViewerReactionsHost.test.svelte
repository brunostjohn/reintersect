<script lang="ts">
  import type { ComponentProps } from "svelte";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import ViewerReactions from "./ViewerReactions.svelte";

  type Props = ComponentProps<typeof ViewerReactions>;

  const props: Props = $props();
</script>

<Tooltip.Provider>
  <ViewerReactions {...props} />
</Tooltip.Provider>
