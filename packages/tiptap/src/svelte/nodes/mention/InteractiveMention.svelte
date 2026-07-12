<script lang="ts">
  import type { Mentionable } from "@/isomorphic";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import FileText from "@lucide/svelte/icons/file-text";
  import { cn, HoverCard } from "@reintersect/ui";
  import MentionVisual from "./MentionVisual.svelte";
  import { getMentionAdapter } from "./searchContext";

  interface Props {
    id: string | null;
    text?: string | null;
    itemType?: Mentionable | null;
    emoji?: string | null;
    contextLabel?: string | null;
    class?: string;
  }

  const { id, text, itemType, emoji, contextLabel, class: className }: Props = $props();
  const resolvedType = $derived(itemType ?? "person");
  const resolvedId = $derived(id ?? "");
  const label = $derived(text ?? id ?? "");
  const mentionAdapter = getMentionAdapter();
  const MentionDetails = mentionAdapter?.details;
  const accessibleLabel = $derived(
    resolvedType === "post" && contextLabel ? `${contextLabel}, ${label}` : label,
  );
  const clipboardAttrs = $derived({
    "data-type": "mention",
    "data-id": resolvedId,
    "data-text": label,
    "data-mention-type": resolvedType,
    "data-mention-id": resolvedId,
    "data-mention-emoji": emoji ?? undefined,
    "data-mention-context": contextLabel ?? undefined,
  });
  const TYPE_LABELS: Record<Mentionable, string> = {
    person: "Person",
    circle: "Circle",
    post: "Post",
  };
  const isHighlighted = $derived(
    resolvedType === "person" && resolvedId === mentionAdapter?.highlightedPersonId,
  );
  const chipClass = $derived(
    cn(
      "mention-chip inline-flex h-5 max-w-full items-center gap-1 rounded-md border px-1.5 align-middle text-[0.92em] font-normal leading-none no-underline decoration-transparent transition-[background-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
      isHighlighted
        ? "border-brand-500/35 bg-brand-500/15 text-brand-800 hover:bg-brand-500/20 dark:border-brand-400/40 dark:bg-brand-400/20 dark:text-brand-200"
        : "border-border/80 bg-muted/80 text-foreground/85 hover:bg-muted",
      className,
    ),
  );
  let open = $state(false);

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open = !open;
    } else if (event.key === "Escape") {
      open = false;
    }
  };
</script>

{#snippet chipContent()}
  <MentionVisual id={resolvedId} itemType={resolvedType} text={label} {emoji} size="chip" />
  {#if resolvedType === "post" && contextLabel}
    <span class="max-w-24 shrink-0 truncate no-underline decoration-transparent"
      >{contextLabel}</span
    >
    <ChevronRight class="text-muted-foreground size-3 shrink-0" aria-hidden="true" />
    <FileText class="size-3 shrink-0 opacity-75" aria-hidden="true" />
  {/if}
  <span class="truncate no-underline decoration-transparent">{label}</span>
{/snippet}

{#if MentionDetails}
  <HoverCard.Root bind:open openDelay={300} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child(_trigger)}
        <span
          {..._trigger.props}
          {...clipboardAttrs}
          class={chipClass}
          role="button"
          tabindex="0"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`${TYPE_LABELS[resolvedType]} mention: ${accessibleLabel}`}
          onclick={() => {
            open = true;
          }}
          onkeydown={handleKeydown}
        >
          {@render chipContent()}
        </span>
      {/snippet}
    </HoverCard.Trigger>
    <HoverCard.Content
      class="w-72 rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      align="start"
      sideOffset={6}
      role="dialog"
      aria-label={`${accessibleLabel} mention details`}
    >
      <MentionDetails id={resolvedId} {label} type={resolvedType} />
    </HoverCard.Content>
  </HoverCard.Root>
{:else}
  <span
    {...clipboardAttrs}
    class={chipClass}
    aria-label={`${TYPE_LABELS[resolvedType]} mention: ${accessibleLabel}`}
  >
    {@render chipContent()}
  </span>
{/if}
