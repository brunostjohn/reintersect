<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import ConversationLabelLine from "./ConversationLabelLine.svelte";

  const props: ComponentProps<typeof ConversationLabelLine> = $props();

  setIsPhoneContext();
</script>

<ConversationLabelLine {...props} />
