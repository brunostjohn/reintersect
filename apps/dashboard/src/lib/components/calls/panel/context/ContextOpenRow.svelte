<script lang="ts">
  import type { CallContextCommitment } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn, mergeProps } from "@reintersect/ui";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import ContextQuoteCard from "./ContextQuoteCard.svelte";
  import { commitmentText, dueLabel } from "./callContextModel";
  import { CONTEXT_GLYPH } from "./contextStyles";

  interface Props {
    commitment: CallContextCommitment;
    onopen: () => void;
  }

  const { commitment, onopen }: Props = $props();

  const text = $derived(commitmentText(commitment));
  const due = $derived(dueLabel(commitment.dueAt));
  const ROW =
    "flex w-full min-w-0 items-start gap-2 rounded-md px-2 py-1.5 text-[13px] leading-snug transition-colors duration-150";
</script>

{#snippet content()}
  <span class={CONTEXT_GLYPH} aria-hidden="true">
    <span class="size-3.5 rounded-full border-[1.5px] border-foreground/30"></span>
  </span>
  <span class="flex min-w-0 flex-1 flex-col">
    <span class="text-foreground [overflow-wrap:anywhere] [text-wrap:pretty]">{text}</span>
    <span
      class="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground"
    >
      <AvatarWrapper memberId={commitment.memberId} sizes="16px" class="size-4 shrink-0" />
      <span class="min-w-0 truncate text-foreground/80">{commitment.name}</span>
      <span aria-hidden="true">·</span>
      <span class="shrink-0 tabular-nums">{due}</span>
    </span>
  </span>
{/snippet}

{#if commitment.permalink}
  <ContextQuoteCard
    quote={commitment.quote}
    href={commitment.permalink}
    label={m.calls_panel_context_commitment_quote_label({ name: commitment.name })}
    {onopen}
  >
    {#snippet trigger(triggerProps)}
      <a
        {...mergeProps(triggerProps, {
          onclick: onopen,
          class: cn(
            ROW,
            "hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          ),
        })}
        href={commitment.permalink ?? undefined}
      >
        {@render content()}
      </a>
    {/snippet}
  </ContextQuoteCard>
{:else}
  <div class={ROW}>{@render content()}</div>
{/if}
