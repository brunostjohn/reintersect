<script module lang="ts">
  import type { GranolaExcerptKind } from "./granolaExcerpt";

  const INDENT_STEP_PX = 13;
  const ROW_CLASS = "flex min-w-0 items-start gap-1.5";
  const MARK_CLASS =
    "rounded-[3px] bg-muted px-[3px] font-mono text-[0.9em] text-foreground/90 ring-1 ring-muted";
  const BULLET = "•";

  const gapClass = (index: number, kind: GranolaExcerptKind) => {
    if (index === 0) return "";

    return kind === "heading" ? "mt-2" : "mt-[3px]";
  };
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { GranolaExcerptSpan } from "./granolaExcerpt";
  import { cn } from "@reintersect/ui/utils";
  import { useResizeObserver } from "runed";
  import { granolaExcerptLines } from "./granolaExcerpt";

  interface Props {
    content: JSONContent;
    class?: string;
  }

  const { content, class: className }: Props = $props();

  const lines = $derived(granolaExcerptLines(content));

  let bodyElement = $state<HTMLElement | null>(null);
  let overflowing = $state(false);

  const measureOverflow = () => {
    if (bodyElement === null) return;

    overflowing = bodyElement.scrollHeight - bodyElement.clientHeight > 1;
  };

  $effect(() => {
    void lines;
    measureOverflow();
  });

  useResizeObserver(() => bodyElement, measureOverflow);

  const spanClass = (span: GranolaExcerptSpan) =>
    cn(
      span.bold && "font-medium text-foreground/85",
      span.italic && "italic",
      span.strike && "line-through",
      span.code && MARK_CLASS,
    );
</script>

{#snippet run(spans: readonly GranolaExcerptSpan[])}
  <!-- biome-ignore format: span boundaries are whitespace-sensitive, so the spans must stay adjacent -->
  {#each spans as span, index (index)}<span class={spanClass(span)}>{span.text}</span>{/each}
{/snippet}

<div
  class={cn(
    "max-h-[7.25rem] overflow-hidden",
    overflowing && "[mask-image:linear-gradient(to_bottom,black_5.25rem,transparent_7.25rem)]",
    className,
  )}
  bind:this={bodyElement}
>
  {#each lines as line, index (index)}
    {@const gap = gapClass(index, line.kind)}
    {#if line.kind === "heading"}
      <p class="truncate text-[12px] font-semibold leading-[1.45] text-foreground/85 {gap}">
        {@render run(line.spans)}
      </p>
    {:else if line.kind === "code"}
      <p
        class="{ROW_CLASS} {gap} truncate rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[12px] leading-[1.45]"
        style:margin-left="{line.depth * INDENT_STEP_PX}px"
      >
        {@render run(line.spans)}
      </p>
    {:else if line.kind === "quote"}
      <p
        class="{ROW_CLASS} {gap} border-l border-[color:var(--thread-edge-strong,hsl(var(--border)))] pl-2 italic"
        style:margin-left="{line.depth * INDENT_STEP_PX}px"
      >
        {@render run(line.spans)}
      </p>
    {:else}
      <p class="{ROW_CLASS} {gap}" style:margin-left="{line.depth * INDENT_STEP_PX}px">
        {#if line.marker === BULLET}
          <span
            class="mt-[0.55em] size-[3px] shrink-0 rounded-full bg-current opacity-70"
            aria-hidden="true"
          ></span>
        {:else if line.marker}
          <span class="shrink-0 tabular-nums opacity-70" aria-hidden="true">{line.marker}</span>
        {/if}
        <span class="min-w-0">{@render run(line.spans)}</span>
      </p>
    {/if}
  {/each}
</div>
