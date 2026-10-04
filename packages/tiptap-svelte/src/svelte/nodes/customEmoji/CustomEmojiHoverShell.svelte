<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import * as Drawer from "@reintersect/ui/components/Drawer";
  import * as HoverCard from "@reintersect/ui/components/HoverCard";
  import { cn, mergeProps } from "@reintersect/ui/utils";
  import { onDestroy, type Snippet } from "svelte";
  import { useHydratedIsPhone } from "#svelte/hydratedIsPhone.svelte.ts";

  interface Props {
    name: string;
    accessibleLabel: string;
    class?: string;
    onDetailsActiveChange?: (active: boolean) => void;
    trigger: Snippet<[Record<string, unknown>]>;
    details: Snippet;
  }

  const {
    name,
    accessibleLabel,
    class: className,
    onDetailsActiveChange,
    trigger,
    details,
  }: Props = $props();

  const isPhone = useHydratedIsPhone();

  const triggerClass = $derived(
    cn(
      "rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
      className,
    ),
  );
  let open = $state(false);
  let closeTimer: number | undefined;

  const cancelScheduledClose = () => {
    if (closeTimer === undefined) return;
    window.clearTimeout(closeTimer);
    closeTimer = undefined;
  };

  const setOpen = (nextOpen: boolean) => {
    open = nextOpen;
    onDetailsActiveChange?.(nextOpen);
  };

  const beginDetails = () => {
    cancelScheduledClose();
    onDetailsActiveChange?.(true);
  };

  const focusDetails = () => {
    cancelScheduledClose();
    setOpen(true);
  };

  const scheduleClose = () => {
    cancelScheduledClose();
    closeTimer = window.setTimeout(() => {
      setOpen(false);
      closeTimer = undefined;
    }, 120);
  };

  const activate = (event: MouseEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    event.preventDefault();
    focusDetails();
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      cancelScheduledClose();
      setOpen(false);
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;

    event.preventDefault();
    focusDetails();
  };

  onDestroy(() => {
    cancelScheduledClose();
    onDetailsActiveChange?.(false);
  });
</script>

{#if isPhone.current}
  <Drawer.Root bind:open={() => open, setOpen} fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child(_trigger)}
        {@render emojiTrigger(_trigger.props)}
      {/snippet}
    </Drawer.Trigger>

    <Drawer.Content class="max-h-[85dvh] overflow-hidden">
      <Drawer.Title class="sr-only">
        {m.editor_custom_emoji_details_label({ label: accessibleLabel })}
      </Drawer.Title>
      <div class="min-h-0 overflow-y-auto pb-6 pt-2">{@render details()}</div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <HoverCard.Root bind:open={() => open, setOpen} openDelay={700} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child(_trigger)}
        {@render emojiTrigger(_trigger.props)}
      {/snippet}
    </HoverCard.Trigger>
    <HoverCard.Content
      class="w-[296px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      align="start"
      sideOffset={6}
      role="dialog"
      aria-label={m.editor_custom_emoji_details_label({ label: accessibleLabel })}
      onpointerenter={beginDetails}
      onfocusin={focusDetails}
      onfocusout={scheduleClose}
    >
      {@render details()}
    </HoverCard.Content>
  </HoverCard.Root>
{/if}

{#snippet emojiTrigger(rawTriggerProps: Record<string, unknown>)}
  {@const {
    role: _role,
    href: _href,
    "aria-haspopup": _ariaHaspopup,
    "aria-expanded": _ariaExpanded,
    ...triggerProps
  } = rawTriggerProps}
  {@render trigger(
    mergeProps(triggerProps, {
      class: triggerClass,
      role: "button",
      tabindex: 0,
      "aria-haspopup": "dialog",
      "aria-expanded": open,
      "aria-label": m.editor_custom_emoji_trigger_label({ name }),
      onpointerenter: isPhone.current ? undefined : beginDetails,
      onpointerleave: isPhone.current ? undefined : scheduleClose,
      onfocus: focusDetails,
      onblur: scheduleClose,
      onclick: activate,
      onkeydown: handleKeydown,
    }),
  )}
{/snippet}
