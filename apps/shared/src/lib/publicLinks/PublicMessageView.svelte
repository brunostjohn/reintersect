<script lang="ts">
  import type { PublicLinkWire } from "./types";
  import ViewerChatMessage from "@reintersect/connect-svelte/components/ViewerChatMessage";
  import { m } from "@reintersect/copy/messages";
  import { chatMessageView } from "$lib/publicLinks/chatMessages/messageView";

  interface Props {
    link: Extract<PublicLinkWire, { kind: "chatMessage" }>;
  }

  const { link }: Props = $props();

  const { message, conversation } = $derived(link.payload);
</script>

<div class="-mx-2 min-w-0" data-testid="public-message">
  <h1 class="sr-only">{m.public_links_viewer_message_title({ name: message.author.name })}</h1>
  <ViewerChatMessage
    message={chatMessageView(message)}
    conversation={conversation === null
      ? null
      : { id: message.id, title: conversation.title, href: null }}
  />
</div>
