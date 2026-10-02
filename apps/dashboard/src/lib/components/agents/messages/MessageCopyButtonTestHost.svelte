<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Tooltip } from "@reintersect/ui";
  import MessageCopyButton from "$lib/components/agents/messages/MessageCopyButton.svelte";

  type Props = ComponentProps<typeof MessageCopyButton>;

  const props: Props = $props();
</script>

<Tooltip.Provider>
  <MessageCopyButton {...props} />
</Tooltip.Provider>
