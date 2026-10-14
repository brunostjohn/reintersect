<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import DividerLine from "$lib/components/circleChat/primitives/DividerLine.svelte";
</script>

<DividerLine ruleClass="bg-destructive" data-chat-unread-divider="">
  <span class="shrink-0 font-medium text-destructive" aria-hidden="true">
    {m.common_labels_new_badge()}
  </span>
  <span class="sr-only">{m.circle_chat_stream_unread_label()}</span>
</DividerLine>
