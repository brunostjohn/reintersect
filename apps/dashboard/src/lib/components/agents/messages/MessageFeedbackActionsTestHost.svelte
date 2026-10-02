<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import MessageFeedbackActions from "$lib/components/agents/messages/MessageFeedbackActions.svelte";

  type Props = ComponentProps<typeof MessageFeedbackActions>;

  const props: Props = $props();
</script>

<Tooltip.Provider>
  <MessageFeedbackActions {...props} />
</Tooltip.Provider>
