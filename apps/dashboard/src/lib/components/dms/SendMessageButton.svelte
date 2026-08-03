<script lang="ts">
  import SendHorizonal from "@lucide/svelte/icons/send-horizonal";
  import { Button, IsPhone, mergeProps, Tooltip } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";

  interface Props {
    readyToSend: boolean;
    onSendMessage: () => void;
  }

  const { readyToSend, onSendMessage }: Props = $props();
  const isPhone = new IsPhone();

  const preserveMobileEditorFocus = (event: PointerEvent) => {
    if (!isPhone.current) return;

    event.preventDefault();
  };
</script>

<Tooltip.Root delayDuration={700} disabled={!readyToSend}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...mergeProps(props, {
          onclick: onSendMessage,
          onpointerdown: preserveMobileEditorFocus,
        })}
        {...testIdProps("sendMessageButton")}
        class="ml-auto h-8 w-8 rounded-full bg-brand-500/70 text-white transition-all hover:bg-brand-500"
        disabled={!readyToSend}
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
