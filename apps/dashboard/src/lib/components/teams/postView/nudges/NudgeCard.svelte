<script lang="ts">
  import type { Component } from "svelte";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade, fly } from "svelte/transition";

  interface Props {
    Icon: Component<{ class?: string }>;
    heading: string;
    body: string;
    action: string;
    dismissLabel: string;
    class?: string;
    onAction: () => void;
    onDismiss: () => void;
  }

  const {
    Icon,
    heading,
    body,
    action,
    dismissLabel,
    class: className,
    onAction,
    onDismiss,
  }: Props = $props();

  const ENTER_MS = 260;
  const LEAVE_MS = 140;
</script>

<div
  class={cn(
    "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-3 rounded-xl border border-dashed border-border bg-card px-4 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4 sm:px-5",
    className,
  )}
  role="status"
  in:fly={{ y: 6, duration: prefersReducedMotion.current ? 0 : ENTER_MS }}
  out:fade={{ duration: prefersReducedMotion.current ? 0 : LEAVE_MS }}
>
  <span
    class="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground"
    aria-hidden="true"
  >
    <Icon class="size-4" />
  </span>
  <div class="min-w-0">
    <p class="text-sm font-semibold leading-snug text-foreground [text-wrap:pretty]">{heading}</p>
    <p class="mt-0.5 text-pretty text-[13px] leading-snug text-muted-foreground">{body}</p>
  </div>
  <div class="col-start-2 flex items-center gap-1 sm:col-start-3 sm:row-start-1">
    <Button size="sm" onclick={onAction}>{action}</Button>
    <Button variant="ghost" size="sm" class="text-muted-foreground sm:hidden" onclick={onDismiss}>
      {m.common_actions_dismiss()}
    </Button>
    <Button
      variant="ghost"
      size="icon"
      class="hidden size-8 text-muted-foreground hover:text-foreground sm:inline-flex"
      aria-label={dismissLabel}
      onclick={onDismiss}
    >
      <X class="size-4" aria-hidden="true" />
    </Button>
  </div>
</div>
