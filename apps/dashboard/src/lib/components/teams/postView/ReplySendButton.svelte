<script lang="ts">
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { m } from "@reintersect/copy/messages";
  import { Button, mergeProps, Tooltip } from "@reintersect/ui";
  import { Shortcut } from "$lib/components";
  import { testIdProps } from "$lib/utils";

  interface Props {
    onSend: () => void;
    readyToSend: boolean;
    sendsOnEnter: boolean;
    resolveOnSend?: boolean;
  }

  const { onSend, readyToSend, sendsOnEnter, resolveOnSend = false }: Props = $props();
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props: tooltipProps })}
      <Button
        {...mergeProps(tooltipProps, {
          onclick: onSend,
        })}
        {...testIdProps("sendReplyButton")}
        aria-label={resolveOnSend ? m.circles_reply_send_and_resolve() : m.common_actions_send()}
        class="aspect-square size-8 rounded-full border border-brand-500 bg-brand-600 text-white hover:border-brand-600 hover:bg-brand-700 md:size-6"
        size="icon"
        disabled={!readyToSend}
      >
        {#if resolveOnSend}
          <Gavel />
        {:else}
          <ArrowUp />
        {/if}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Portal>
    <Tooltip.Content class="flex gap-2" collisionPadding={8}>
      <p>{resolveOnSend ? m.circles_reply_send_and_resolve() : m.common_actions_send()}</p>
      <Shortcut meta={!sendsOnEnter} enter />
    </Tooltip.Content>
  </Tooltip.Portal>
</Tooltip.Root>
