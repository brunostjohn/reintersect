<script module lang="ts">
  const TOOLTIP_DELAY_MS = 700;

  const OUT_OF_TAB_ORDER = { tabindex: -1 };
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { Timestamp, Tooltip } from "@reintersect/ui";

  interface Props {
    time: number;
    live: boolean;
    focusable?: boolean;
    class?: string;
  }

  const { time, live, focusable = true, class: className }: Props = $props();

  let open = $state(false);
  let armed = $state(false);
  const focusHandoff = { pending: false };

  const fullTime = $derived(
    open ? new Date(time).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" }) : "",
  );

  const armOnFocus = () => {
    focusHandoff.pending = true;
    armed = true;
  };

  const takeFocus: Attachment<HTMLElement> = (node) => {
    if (!focusHandoff.pending) return;

    focusHandoff.pending = false;
    node.focus();
  };
</script>

{#if live && armed}
  <Tooltip.Root delayDuration={TOOLTIP_DELAY_MS} bind:open>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Timestamp
          {...props}
          {...focusable ? {} : OUT_OF_TAB_ORDER}
          size="xs"
          {time}
          variant="timeOfDay"
          live={false}
          class={className}
          data-chat-timestamp=""
          {@attach takeFocus}
        />
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{fullTime}</Tooltip.Content>
  </Tooltip.Root>
{:else}
  <Timestamp
    size="xs"
    {time}
    variant="timeOfDay"
    live={false}
    class={className}
    data-chat-timestamp=""
    tabindex={live && focusable ? 0 : undefined}
    onpointerenter={live ? () => (armed = true) : undefined}
    onfocus={live && focusable ? armOnFocus : undefined}
  />
{/if}
