<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import CircleHelp from "@lucide/svelte/icons/circle-help";
  import LockKeyhole from "@lucide/svelte/icons/lock-keyhole";
  import { m } from "@reintersect/copy/messages";
  import * as Drawer from "@reintersect/ui/components/Drawer";
  import * as HoverCard from "@reintersect/ui/components/HoverCard";
  import { cn, mergeProps } from "@reintersect/ui/utils";
  import { onDestroy, type Snippet } from "svelte";
  import { useHydratedIsPhone } from "#svelte/hydratedIsPhone.svelte.ts";
  import InlineLinkContextMenu from "#svelte/nodes/InlineLinkContextMenu.svelte";
  import { mentionChipClass } from "./chipClass.ts";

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

  const isPhone = useHydratedIsPhone();

  const clipboardAttrs = $derived({
    "data-type": "mention",
    "data-id": id,
    "data-text": label,
    "data-mention-type": serializedType,
    "data-mention-id": id,
    "data-mention-emoji": emoji ?? undefined,
    "data-mention-context": contextLabel ?? undefined,
  });
  const chipClass = $derived(cn(mentionChipClass(highlighted), className));
  const actionable = $derived(
    status === "available" && href !== undefined && onActivate !== undefined,
  );
  let open = $state(false);
  let menuOpen = $state(false);
  let closeTimer: number | undefined;

  const cancelScheduledClose = () => {
    if (closeTimer === undefined) return;
    window.clearTimeout(closeTimer);
    closeTimer = undefined;
  };

  const setOpen = (nextOpen: boolean) => {
    if (nextOpen && menuOpen) return;
    if (nextOpen) cancelScheduledClose();
    open = nextOpen;
    onDetailsActiveChange?.(nextOpen);
  };

  const beginDetails = () => {
    if (menuOpen) return;
    cancelScheduledClose();
    onDetailsActiveChange?.(true);
  };

  const pressDetails = (event: PointerEvent) => {
    if (event.isPrimary && event.button === 0) beginDetails();
  };

  const releaseDetails = () => {
    if (!open) scheduleClose();
  };

  const focusDetails = () => {
    if (isPhone.current) return;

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

{#snippet mentionDetails()}
  {#if isPhone.current}
    <Drawer.Content class="max-h-[85dvh] overflow-hidden">
      <Drawer.Title class="sr-only">
        {m.mentions_shell_details_label({ label: accessibleLabel })}
      </Drawer.Title>
      <div class="min-h-0 overflow-y-auto pb-6 pt-2">{@render details()}</div>
    </Drawer.Content>
  {:else}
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
  {/if}
{/snippet}

{#if isPhone.current}
  <Drawer.Root bind:open={() => open, setOpen} fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child(_trigger)}
        {@render mentionTrigger(_trigger.props)}
      {/snippet}
    </Drawer.Trigger>{@render mentionDetails()}
  </Drawer.Root>
{:else}
  <HoverCard.Root bind:open={() => open, setOpen} openDelay={750} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child(_trigger)}
        {@render mentionTrigger(_trigger.props)}
      {/snippet}
    </HoverCard.Trigger>{@render mentionDetails()}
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
    onpointerdown: pressDetails,
    onpointerup: releaseDetails,
    onpointercancel: releaseDetails,
    onfocus: focusDetails,
    onblur: scheduleClose,
    onclick: activate,
  })}
  <InlineLinkContextMenu
    href={actionable ? href : undefined}
    disabled={isPhone.current}
    onOpenChange={(next) => {
      menuOpen = next;
      if (next) {
        cancelScheduledClose();
        setOpen(false);
      }
    }}
  >
    {#snippet children(menuProps, menu)}
      {#if isPhone.current}
        <button
          {...mergeProps(mergedTriggerProps, menuProps)}
          {...clipboardAttrs}
          type="button"
          class={chipClass}
          aria-label={m.mentions_shell_chip_label({ typeLabel, label: accessibleLabel })}
          aria-haspopup="dialog"
          aria-expanded={open}
        >
          {@render mentionContent()}{@render menu()}
        </button>
      {:else}
        <a
          {...mergeProps(mergedTriggerProps, menuProps)}
          {...clipboardAttrs}
          href={actionable ? href : undefined}
          draggable="false"
          class={chipClass}
          aria-label={m.mentions_shell_chip_label({ typeLabel, label: accessibleLabel })}
          aria-haspopup="dialog"
          aria-expanded={open}
        >
          {@render mentionContent()}{@render menu()}
        </a>
      {/if}
    {/snippet}
  </InlineLinkContextMenu>
{/snippet}
