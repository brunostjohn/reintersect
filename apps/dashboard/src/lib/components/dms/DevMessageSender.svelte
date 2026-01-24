<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { createId } from "@paralleldrive/cuid2";
  import { onDestroy } from "svelte";
  import { mutators } from "@reintersect/backend/zeroSchema";
  import type { useZero } from "$lib/components/zero";

  interface Props {
    toMemberId: string;
    z: ReturnType<typeof useZero>;
  }

  const { toMemberId, z }: Props = $props();

  let isSendingMessages = $state(false);
  let intervalId: ReturnType<typeof setInterval> | null = null;

  const handleSendMultipleMessages = () => {
    if (isSendingMessages) return;

    isSendingMessages = true;
    let count = 0;

    const sendMessage = () => {
      if (count >= 7) {
        isSendingMessages = false;
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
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
        })
      );

      message.client.catch((e) => {
        console.error("Failed to send message", e);
      });
      message.server.catch((e) => {
        console.error("Failed to send message on server", e);
      });

      count++;
    };

    // Wait 3 seconds before sending the first message
    setTimeout(() => {
      sendMessage(); // Send first message after 3 seconds
      intervalId = setInterval(sendMessage, 1000);
    }, 3000);
  };

  onDestroy(() => {
    if (intervalId) {
      clearInterval(intervalId);
    }
  });
</script>

<Button
  class="absolute right-10 top-20 z-10"
  onclick={handleSendMultipleMessages}
  disabled={isSendingMessages}
>
  {isSendingMessages ? "Sending..." : "Send Auto Messages"}
</Button>
