<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import CircleHelp from "@lucide/svelte/icons/circle-help";
  import LockKeyhole from "@lucide/svelte/icons/lock-keyhole";
  import { m } from "@reintersect/copy/messages";
  import { cn, Drawer, HoverCard, mergeProps, useIsPhone } from "@reintersect/ui";
  import { onDestroy, type Snippet } from "svelte";

  interface Props {
    id: string;
    label: string;
    serializedType: string;
    typeLabel: string;
    accessibleLabel?: string;
    emoji?: string | null;
    contextLabel?: string | null;
    highlighted?: boolean;
    status: MentionStatus;
    unavailableTitle: string;
    class?: string;
    detailsClass?: string;
    href?: string;
    onActivate?: () => void;
    onDetailsActiveChange?: (active: boolean) => void;
    chip: Snippet;
    details: Snippet;
  }

  const {
    id,
    label,
    serializedType,
    typeLabel,
    accessibleLabel = label,
    emoji,
    contextLabel,
    highlighted = false,
    status,
    unavailableTitle,
    class: className,
    detailsClass,
    href,
    onActivate,
    onDetailsActiveChange,
    chip,
    details,
  }: Props = $props();

  const isPhone = useIsPhone();

  const clipboardAttrs = $derived({
    "data-type": "mention",
    "data-id": id,
    "data-text": label,
    "data-mention-type": serializedType,
    "data-mention-id": id,
    "data-mention-emoji": emoji ?? undefined,
    "data-mention-context": contextLabel ?? undefined,
  });
  const chipClass = $derived(
    cn(
      "mention-chip notiptap inline-flex h-[1lh] max-w-full items-center gap-1 rounded-md border px-1.5 align-middle -translate-y-[0.1em] font-normal leading-[inherit] no-underline decoration-transparent transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
      highlighted
        ? "border-brand-500/35 bg-brand-500/15 text-brand-800 hover:bg-brand-500/20 dark:border-brand-400/40 dark:bg-brand-400/20 dark:text-brand-200"
        : "border-border/80 bg-muted/80 text-foreground/85 hover:bg-muted",
      className,
    ),
  );
  const actionable = $derived(
    status === "available" && href !== undefined && onActivate !== undefined,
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

    if (isPhone.current) {
      event.preventDefault();
      setOpen(true);
      return;
    }

    if (!actionable) return;

    cancelScheduledClose();
    setOpen(false);
    event.preventDefault();
    onActivate?.();
  };

  onDestroy(() => {
    cancelScheduledClose();
    onDetailsActiveChange?.(false);
  });
</script>

{#snippet mentionContent()}
  {@render chip()}
  {#if status === "unavailable"}
    <span
      class="text-muted-foreground flex size-3 shrink-0 items-center justify-center"
      data-mention-unavailable
      aria-label={m.mentions_shell_unavailable_label({ typeLabel })}
      title={unavailableTitle}
    >
      <LockKeyhole class="size-3" aria-hidden="true" />
    </span>
  {:else if status === "error"}
    <span
      class="text-destructive flex size-3 shrink-0 items-center justify-center"
      data-mention-error
      aria-label={m.mentions_shell_error_label({ typeLabel })}
      title={m.mentions_shell_error_title()}
    >
      <CircleAlert class="size-3" aria-hidden="true" />
    </span>
  {:else if status === "unsupported"}
    <span
      class="text-muted-foreground flex size-3 shrink-0 items-center justify-center"
      aria-label={m.mentions_shell_unsupported_label()}
      title={unavailableTitle}
    >
      <CircleHelp class="size-3" aria-hidden="true" />
    </span>
  {/if}
{/snippet}

{#if isPhone.current}
  <Drawer.Root bind:open={() => open, setOpen} fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child(_trigger)}
        {@render mentionTrigger(_trigger.props)}
      {/snippet}
    </Drawer.Trigger>

    <Drawer.Content class="max-h-[85dvh] overflow-hidden">
      <Drawer.Title class="sr-only">
        {m.mentions_shell_details_label({ label: accessibleLabel })}
      </Drawer.Title>
      <div class="min-h-0 overflow-y-auto pb-6 pt-2">{@render details()}</div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <HoverCard.Root bind:open={() => open, setOpen} openDelay={700} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child(_trigger)}
        {@render mentionTrigger(_trigger.props)}
      {/snippet}
    </HoverCard.Trigger>
    <HoverCard.Content
      class={cn(
        "max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75",
        detailsClass ?? "w-[296px]",
      )}
      align="start"
      sideOffset={6}
      role="dialog"
      aria-label={m.mentions_shell_details_label({ label: accessibleLabel })}
      onpointerenter={beginDetails}
      onfocusin={focusDetails}
      onfocusout={scheduleClose}
    >
      {@render details()}
    </HoverCard.Content>
  </HoverCard.Root>
{/if}

{#snippet mentionTrigger(rawTriggerProps: Record<string, unknown>)}
  {@const {
    role: _role,
    "aria-haspopup": _ariaHaspopup,
    "aria-expanded": _ariaExpanded,
    ...triggerProps
  } = rawTriggerProps}
  {@const mergedTriggerProps = mergeProps(triggerProps, {
    onpointerenter: isPhone.current ? undefined : beginDetails,
    onpointerleave: isPhone.current ? undefined : scheduleClose,
    onfocus: focusDetails,
    onblur: scheduleClose,
    onclick: activate,
  })}
  {#if isPhone.current}
    <button
      {...mergedTriggerProps}
      {...clipboardAttrs}
      type="button"
      class={chipClass}
      aria-label={m.mentions_shell_chip_label({ typeLabel, label: accessibleLabel })}
      aria-haspopup="dialog"
      aria-expanded={open}
    >
      {@render mentionContent()}
    </button>
  {:else}
    <a
      {...mergedTriggerProps}
      {...clipboardAttrs}
      href={actionable ? href : undefined}
      draggable="false"
      class={chipClass}
      aria-label={m.mentions_shell_chip_label({ typeLabel, label: accessibleLabel })}
      aria-haspopup="dialog"
      aria-expanded={open}
    >
      {@render mentionContent()}
    </a>
  {/if}
{/snippet}
