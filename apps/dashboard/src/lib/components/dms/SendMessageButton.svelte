<script lang="ts">
  import SendHorizonal from "@lucide/svelte/icons/send-horizonal";
  import { Button, Tooltip } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";

  interface Props {
    readyToSend: boolean;
    onSendMessage: () => void;
  }

  const { readyToSend, onSendMessage }: Props = $props();
</script>

<Tooltip.Root delayDuration={700} disabled={!readyToSend}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        {...testIdProps("sendMessageButton")}
        class="ml-auto h-8 w-8 rounded-full bg-[#9068f7aa] text-white transition-all hover:bg-[#9068f7ff]"
        disabled={!readyToSend}
        onclick={onSendMessage}
      >
        <SendHorizonal />
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="flex flex-col justify-center gap-1 text-center">
    <p>Send message</p>
    <span class="rounded-md bg-muted px-2 py-1 text-xs"> ↵ </span>
  </Tooltip.Content>
</Tooltip.Root>
