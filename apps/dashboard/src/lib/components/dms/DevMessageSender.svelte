<!-- i18n-ignore-file: devtools-only panel mounted from lib/devtools -->
<script lang="ts">
  import { createId } from "@paralleldrive/cuid2";
  import { Button } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { onDestroy } from "svelte";
  import { useZero } from "$lib/components/zero";

  interface Props {
    toMemberId: string;
  }

  const { toMemberId }: Props = $props();

  const z = useZero();
  const messageSendCount = 5;
  const messageSendInterval = 1000;
  const messageSendDelay = 3000;

  let intervalId = $state<ReturnType<typeof setInterval> | null>(null);
  let timeoutId = $state<ReturnType<typeof setTimeout> | null>(null);
  const isSendingMessages = $derived(timeoutId !== null || intervalId !== null);

  const handleSendMultipleMessages = () => {
    if (isSendingMessages) return;

    let count = 0;

    const sendMessage = () => {
      if (count >= messageSendCount) {
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        return;
      }

      const message = z.mutate(
        mutators.message.create({
          content: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: `Test message ${count + 1}`,
                  },
                ],
              },
            ],
          },
          toMemberId,
          id: createId(),
          createdAt: Date.now(),
          conversationId: createId(),
          reverseConversationId: createId(),
        }),
      );

      message.client.catch((e) => {
        console.error("Failed to send message", e);
      });
      message.server.catch((e) => {
        console.error("Failed to send message on server", e);
      });

      count++;
    };

    timeoutId = setTimeout(() => {
      sendMessage();
      timeoutId = null;
      intervalId = setInterval(sendMessage, messageSendInterval);
    }, messageSendDelay);
  };

  onDestroy(() => {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    if (intervalId) {
      clearInterval(intervalId);
    }
  });
</script>

<Button onclick={handleSendMultipleMessages} disabled={isSendingMessages}>
  {#if isSendingMessages}
    {#if timeoutId}
      Waiting...
    {:else}
      Sending...
    {/if}
  {:else}
    Send Auto Messages
  {/if}
</Button>
