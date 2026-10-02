<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import CodingToolActivity from "./CodingToolActivity.svelte";

  type Props = ComponentProps<typeof CodingToolActivity>;

  const props: Props = $props();
</script>

<Tooltip.Provider>
  <CodingToolActivity {...props} />
</Tooltip.Provider>
