<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import CommitCard from "./CommitCard.svelte";

  type Props = ComponentProps<typeof CommitCard>;

  const props: Props = $props();
</script>

<Tooltip.Provider>
  <CommitCard {...props} />
</Tooltip.Provider>
