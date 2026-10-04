<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    description: string;
  }

  const { description }: Props = $props();

  let expanded = $state(false);
  let hasOverflow = $state(false);

  const toggleExpanded = () => {
    if (hasOverflow) expanded = !expanded;
  };

  const observeOverflow =
    (content: string): Attachment<HTMLSpanElement> =>
    (element) => {
      if (!content) return;

      const updateOverflow = () => {
        const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
        const isOverflowing = element.scrollHeight > lineHeight * 2 + 1;

        hasOverflow = isOverflowing;
        if (!isOverflowing) expanded = false;
      };

      const resizeObserver = new ResizeObserver(updateOverflow);
      resizeObserver.observe(element);
      updateOverflow();

      return () => resizeObserver.disconnect();
    };
</script>

<div class="flex items-start gap-2 pl-2 pr-2 pt-1 sm:hidden">
  <button
    type="button"
    class={`min-w-0 flex-1 rounded-sm text-left text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${hasOverflow ? "cursor-pointer" : "cursor-default"}`}
    aria-expanded={hasOverflow ? expanded : undefined}
    disabled={!hasOverflow}
    onclick={hasOverflow ? toggleExpanded : undefined}
  >
    <span
      {@attach observeOverflow(description)}
      class="mobile-description whitespace-pre-wrap text-[13px] leading-[1.6]"
      data-expanded={expanded ? "true" : "false"}
    >
      {description}
    </span>
  </button>
  {#if hasOverflow}
    <button
      type="button"
      class="inline-flex size-10 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-expanded={expanded}
      aria-label={expanded ? m.circles_description_collapse() : m.circles_description_expand()}
      onclick={toggleExpanded}
    >
      <ChevronDown class={`size-3.5 ${expanded ? "rotate-180" : ""}`} />
    </button>
  {/if}
</div>

<style>
  .mobile-description {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
  }

  .mobile-description[data-expanded="false"] {
    max-height: 3.2em;
    line-clamp: 2;
    -webkit-line-clamp: 2;
  }

  .mobile-description[data-expanded="true"] {
    max-height: 9.6em;
    line-clamp: 6;
    -webkit-line-clamp: 6;
  }
</style>
