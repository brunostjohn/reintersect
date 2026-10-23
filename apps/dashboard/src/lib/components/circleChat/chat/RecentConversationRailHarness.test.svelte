<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import RecentConversationRail from "./RecentConversationRail.svelte";

  const props: ComponentProps<typeof RecentConversationRail> = $props();
</script>

<Tooltip.Provider>
  <RecentConversationRail {...props} />
</Tooltip.Provider>
