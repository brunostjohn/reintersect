<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import CircleHelp from "@lucide/svelte/icons/circle-help";
  import LockKeyhole from "@lucide/svelte/icons/lock-keyhole";
  import { cn, HoverCard } from "@reintersect/ui";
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
    onActivate?: () => void;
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
    onActivate,
    chip,
    details,
  }: Props = $props();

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
      "mention-chip inline-flex h-[1lh] max-w-full items-center gap-1 rounded-md border px-1.5 align-middle font-normal leading-[inherit] no-underline decoration-transparent transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
      highlighted
        ? "border-brand-500/35 bg-brand-500/15 text-brand-800 hover:bg-brand-500/20 dark:border-brand-400/40 dark:bg-brand-400/20 dark:text-brand-200"
        : "border-border/80 bg-muted/80 text-foreground/85 hover:bg-muted",
      className,
    ),
  );
  const actionable = $derived(status === "available" && onActivate !== undefined);
  let open = $state(false);
  let closeTimer: number | undefined;

  const cancelScheduledClose = () => {
    if (closeTimer === undefined) return;
    window.clearTimeout(closeTimer);
    closeTimer = undefined;
  };

  const scheduleClose = () => {
    cancelScheduledClose();
    closeTimer = window.setTimeout(() => {
      open = false;
      closeTimer = undefined;
    }, 120);
  };

  const activate = () => {
    if (!actionable) return;
    cancelScheduledClose();
    open = false;
    onActivate?.();
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activate();
    } else if (event.key === "Escape") {
      open = false;
    }
  };

  const actionableTriggerAttrs = $derived(
    actionable
      ? {
          role: "button" as const,
          tabindex: 0,
          "aria-haspopup": "dialog" as const,
          "aria-expanded": open,
          onclick: activate,
          onkeydown: handleKeydown,
        }
      : {},
  );

  onDestroy(cancelScheduledClose);
</script>

{#snippet mentionContent()}
  {@render chip()}
  {#if status === "unavailable"}
    <span
      class="text-muted-foreground flex size-3 shrink-0 items-center justify-center"
      data-mention-unavailable
      aria-label={`${typeLabel} mention unavailable`}
      title={unavailableTitle}
    >
      <LockKeyhole class="size-3" aria-hidden="true" />
    </span>
  {:else if status === "error"}
    <span
      class="text-destructive flex size-3 shrink-0 items-center justify-center"
      data-mention-error
      aria-label={`${typeLabel} mention could not be loaded`}
      title="This mention could not be loaded"
    >
      <CircleAlert class="size-3" aria-hidden="true" />
    </span>
  {:else if status === "unsupported"}
    <span
      class="text-muted-foreground flex size-3 shrink-0 items-center justify-center"
      aria-label="Unsupported mention type"
      title={unavailableTitle}
    >
      <CircleHelp class="size-3" aria-hidden="true" />
    </span>
  {/if}
{/snippet}

<HoverCard.Root bind:open openDelay={700} closeDelay={120}>
  <HoverCard.Trigger onpointerleave={scheduleClose}>
    {#snippet child(_trigger)}
      {@const {
        role: _role,
        "aria-haspopup": _ariaHaspopup,
        "aria-expanded": _ariaExpanded,
        ...triggerProps
      } = _trigger.props}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <!-- biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useAriaPropsSupportedByRole: trigger remains mounted while availability changes -->
      <span
        {...triggerProps}
        {...clipboardAttrs}
        {...actionableTriggerAttrs}
        class={chipClass}
        aria-label={`${typeLabel} mention: ${accessibleLabel}`}
      >
        {@render mentionContent()}
      </span>
    {/snippet}
  </HoverCard.Trigger>
  <HoverCard.Content
    class="w-fit min-w-[min(16rem,calc(100vw-2rem))] max-w-[min(30rem,calc(100vw-2rem))] rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
    align="start"
    sideOffset={6}
    role="dialog"
    aria-label={`${accessibleLabel} mention details`}
    onpointerenter={cancelScheduledClose}
  >
    {@render details()}
  </HoverCard.Content>
</HoverCard.Root>
