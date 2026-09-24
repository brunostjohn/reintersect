<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import AssistantMessage from "$lib/components/agents/messages/AssistantMessage.svelte";

  type Props = ComponentProps<typeof AssistantMessage>;

  const props: Props = $props();
</script>

<Tooltip.Provider>
  <AssistantMessage {...props} />
</Tooltip.Provider>
