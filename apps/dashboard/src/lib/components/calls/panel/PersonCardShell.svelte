<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { Drawer, HoverCard, mergeProps, useIsPhone } from "@reintersect/ui";
  import { watch } from "runed";
  import { onDestroy } from "svelte";
  import { createAttachmentKey } from "svelte/attachments";
  import { longPress } from "./longPress";

  interface Props {
    name: string;
    hasContent: boolean;
    resolved: boolean;
    onactive: (active: boolean) => void;
    onopen?: () => void;
    children: Snippet;
    details: Snippet;
  }

  const { name, hasContent, resolved, onactive, onopen, children, details }: Props = $props();

  const isPhone = useIsPhone();

  const CLOSE_DELAY_MS = 120;

  let requested = $state(false);
  let closeTimer = $state<number>();

  const open = $derived(requested && hasContent);

  const clearCloseTimer = () => {
    if (closeTimer !== undefined) window.clearTimeout(closeTimer);
    closeTimer = undefined;
  };

  const setOpen = (next: boolean) => {
    clearCloseTimer();
    requested = next;
    onactive(next);
  };

  const beginDetails = () => {
    clearCloseTimer();
    onactive(true);
  };

  const scheduleDetailsClose = () => {
    clearCloseTimer();
    closeTimer = window.setTimeout(() => {
      closeTimer = undefined;
      if (open) return;

      requested = false;
      onactive(false);
    }, CLOSE_DELAY_MS);
  };

  watch(
    () => resolved && !hasContent,
    (nothingToShow) => {
      if (nothingToShow) requested = false;
    },
  );

  watch(
    () => open,
    (opened, before) => {
      if (opened && before === false) onopen?.();
    },
  );

  onDestroy(clearCloseTimer);
</script>

{#snippet trigger(triggerProps: Record<string, unknown>)}
  {@const {
    role: _role,
    "aria-haspopup": _ariaHaspopup,
    "aria-expanded": _ariaExpanded,
    type: _type,
    ...rest
  } = triggerProps}
  <button
    {...mergeProps(rest, { onclick: () => setOpen(true) })}
    type="button"
    class="-my-1 -ml-1 flex min-w-0 flex-1 items-center gap-2.5 rounded-md py-1 pl-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [-webkit-touch-callout:none]"
    aria-label={m.calls_panel_person_details({ name })}
    aria-haspopup="dialog"
    aria-expanded={open}
  >
    {@render children()}
  </button>
{/snippet}

{#if isPhone.current}
  {@render trigger({
    [createAttachmentKey()]: longPress(() => setOpen(true)),
    onpointerdown: beginDetails,
  })}

  <Drawer.Root bind:open={() => open, setOpen}>
    <Drawer.Content class="max-h-[85dvh]">
      <Drawer.Title class="sr-only">{m.calls_panel_person_details({ name })}</Drawer.Title>
      <div class="min-h-0 overflow-y-auto px-1 pb-6">{@render details()}</div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <HoverCard.Root bind:open={() => open, setOpen} openDelay={700} closeDelay={CLOSE_DELAY_MS}>
    <HoverCard.Trigger>
      {#snippet child({ props })}
        {@render trigger(
          mergeProps(props, {
            onpointerenter: beginDetails,
            onpointerleave: scheduleDetailsClose,
            onfocus: () => setOpen(true),
            onblur: scheduleDetailsClose,
          }),
        )}
      {/snippet}
    </HoverCard.Trigger>

    <HoverCard.Content
      class="w-[296px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      align="start"
      sideOffset={6}
      role="dialog"
      aria-label={m.calls_panel_person_details({ name })}
      onpointerenter={beginDetails}
    >
      {@render details()}
    </HoverCard.Content>
  </HoverCard.Root>
{/if}
