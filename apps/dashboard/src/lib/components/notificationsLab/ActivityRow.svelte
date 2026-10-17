<script lang="ts">
  import type { LabStack } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import ReasonMark from "./ReasonMark.svelte";
  import { reasonText } from "./reasons";
  import SubjectGlyph from "./SubjectGlyph.svelte";

  interface Props {
    stack: LabStack;
    selected?: boolean;
    onselect?: () => void;
    onkeydown?: (event: KeyboardEvent) => void;
    class?: string;
  }

  const { stack, selected = false, onselect, onkeydown, class: className }: Props = $props();

  const unread = $derived(stack.state === "new" && stack.newCount > 0);
</script>

<button
  type="button"
  class={cn(
    "grid w-full grid-cols-[16px_minmax(0,1fr)_auto] items-start gap-x-2.5 rounded-lg px-2.5 py-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    selected
      ? "bg-muted/60 [@container_inbox_(max-width:47.99rem)]:hidden"
      : "hover:bg-muted/40",
    className,
  )}
  aria-current={selected ? "true" : undefined}
  data-activity-row={stack.id}
  onclick={onselect}
  {onkeydown}
>
  <span class="flex h-5 items-center justify-center">
    <SubjectGlyph subject={stack.subject} />
  </span>
  <span class="flex min-w-0 flex-col">
    <span
      class={cn(
        "truncate text-[13px] leading-5",
        unread ? "font-semibold text-foreground" : "font-medium text-foreground/80",
      )}
    >
      {stack.title}
    </span>
    <span class="flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
      <ReasonMark {stack} class="size-3.5" />
      <span class="truncate">{reasonText(stack.reason)}</span>
    </span>
  </span>
  <span class="flex h-5 items-center gap-1.5">
    {#if unread}
      <span class="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300" aria-hidden="true"></span>
    {/if}
    <time class="text-[11px] tabular-nums text-muted-foreground">{stack.updatedAt}</time>
  </span>
</button>
