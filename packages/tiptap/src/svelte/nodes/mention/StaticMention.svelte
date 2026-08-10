<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import CircleHelp from "@lucide/svelte/icons/circle-help";
  import FileText from "@lucide/svelte/icons/file-text";
  import { cn } from "@reintersect/ui";
  import { normalizeMentionType } from "./mentionType";

  interface Props {
    id: string | null;
    text?: string | null;
    itemType?: string | null;
    emoji?: string | null;
    contextLabel?: string | null;
    class?: string;
  }

  const { id, text, itemType, emoji, contextLabel, class: className }: Props = $props();

  const type = $derived(normalizeMentionType(itemType));
  const label = $derived(text ?? id ?? "");
  const glyph = $derived(emoji ?? "#");
</script>

<span
  data-type="mention"
  data-id={id}
  data-text={label}
  data-mention-type={itemType ?? "unknown"}
  data-mention-id={id}
  data-mention-emoji={emoji ?? undefined}
  data-mention-context={contextLabel ?? undefined}
  class={cn(
    "mention-chip inline-flex h-[1lh] max-w-full items-center gap-1 rounded-md border border-border/80 bg-muted/80 px-1.5 align-middle font-normal leading-[inherit] text-foreground/85 no-underline decoration-transparent",
    className,
  )}
>
  {#if type === "person"}
    <span class="relative flex size-3.5 shrink-0 overflow-hidden rounded-full">
      <span class="flex size-full items-center justify-center bg-muted"></span>
    </span>
  {:else if type === "unknown"}
    <span
      class="flex size-3.5 shrink-0 select-none items-center justify-center rounded-md bg-muted text-[0.65em] font-semibold text-muted-foreground"
      >?</span
    >
  {:else}
    <span
      class="flex size-3.5 shrink-0 select-none items-center justify-center bg-transparent text-[0.9em] leading-none"
      >{glyph}</span
    >
  {/if}
  {#if type === "post"}
    {#if contextLabel}
      <span class="max-w-40 shrink truncate no-underline decoration-transparent"
        >{contextLabel}</span
      >
      <ChevronRight class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
    {/if}
    <FileText class="size-3 shrink-0 opacity-75" aria-hidden="true" />
  {/if}
  <span class="truncate no-underline decoration-transparent">{label}</span>
  {#if type === "unknown"}
    <span class="flex size-3 shrink-0 items-center justify-center text-muted-foreground">
      <CircleHelp class="size-3" aria-hidden="true" />
    </span>
  {:else}
    <span class="size-3 shrink-0" aria-hidden="true"></span>
  {/if}
</span>
