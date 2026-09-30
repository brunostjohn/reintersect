<script lang="ts">
  import type { CallChatMessage } from "$lib/components/calls/types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { provideGuestRichContent } from "$lib/components/calls/guest/guestCustomEmojiAdapter.svelte";
  import ChatMessage from "./CallChatMessage.svelte";

  interface Props {
    message: CallChatMessage;
    onReact?: (messageId: string, emoji: string) => void;
  }

  const { message, onReact = () => undefined }: Props = $props();

  setIsPhoneContext();
  provideGuestRichContent(() => [message]);
</script>

<Tooltip.Provider>
  <ChatMessage
    {message}
    viewer="guest"
    selfIdentity="guest:participant-you"
    showHeader={true}
    onRetry={() => undefined}
    {onReact}
  />
</Tooltip.Provider>
