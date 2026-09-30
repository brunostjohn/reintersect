<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import CallChatComposer from "./CallChatComposer.svelte";

  interface Props {
    onSend: (body: JSONContent) => void;
  }

  const { onSend }: Props = $props();

  setIsPhoneContext();
</script>

<Tooltip.Provider>
  <CallChatComposer viewer="guest" {onSend} />
</Tooltip.Provider>
