<script lang="ts">
  import SendHorizonal from "@lucide/svelte/icons/send-horizonal";
  import { m } from "@reintersect/copy/messages";
  import { Button, IsPhone, mergeProps, Tooltip } from "@reintersect/ui";
  import { Shortcut } from "$lib/components";
  import { useSendKeyPreferences } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";

  interface Props {
    readyToSend: boolean;
    onSendMessage: () => void;
  }

  const { readyToSend, onSendMessage }: Props = $props();

  const isPhone = new IsPhone();
  const sendKeys = useSendKeyPreferences();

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
  <Tooltip.Content class="flex flex-col items-center justify-center gap-1 text-center">
    <p>{m.common_actions_send_message()}</p>
    {#if !isPhone.current}
      <Shortcut meta={!sendKeys.messagesSendOnEnter} enter />
    {/if}
  </Tooltip.Content>
</Tooltip.Root>
