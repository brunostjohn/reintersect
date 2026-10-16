<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { CallViewerKind } from "$lib/components/calls/types";
  import type { CallChatConversation } from "./callChatSurface.svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import CallChatComposer from "./CallChatComposer.svelte";
  import { provideCallChatConversation } from "./callChatSurface.svelte";

  interface Props {
    onSend: (body: JSONContent) => void;
    viewer?: CallViewerKind;
    conversation?: CallChatConversation;
  }

  const { onSend, viewer = "guest", conversation }: Props = $props();

  setIsPhoneContext();
  provideCallChatConversation(() => conversation);
</script>

<Tooltip.Provider>
  <CallChatComposer {viewer} {onSend} />
</Tooltip.Provider>
