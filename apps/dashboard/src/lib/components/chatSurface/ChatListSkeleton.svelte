<script module lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { Array } from "effect";

  type ChatListSkeletonVariant = "circle" | "dm" | "pane";

  interface HeadBlock {
    readonly kind: "head";
    readonly author: number;
    readonly lines: ReadonlyArray<number>;
    readonly reply?: number;
    readonly topic?: number;
  }

  interface MoreBlock {
    readonly kind: "more";
    readonly lines: ReadonlyArray<number>;
    readonly tray?: boolean;
  }

  interface DayBlock {
    readonly kind: "day";
    readonly width: number;
  }

  interface StatusBlock {
    readonly kind: "status";
    readonly width: number;
  }

  type SkeletonBlock = HeadBlock | MoreBlock | DayBlock | StatusBlock;

  const PATTERN: ReadonlyArray<SkeletonBlock> = [
    { kind: "head", author: 2, lines: [70] },
    { kind: "more", lines: [33] },
    { kind: "head", author: 3, lines: [88, 52] },
    { kind: "more", lines: [45] },
    { kind: "head", author: 0, lines: [61] },
    { kind: "more", lines: [38] },
    { kind: "more", lines: [86, 47] },
    { kind: "head", author: 1, lines: [52] },
    { kind: "day", width: 56 },
    { kind: "head", author: 2, lines: [74], topic: 88 },
    { kind: "more", lines: [31] },
    { kind: "head", author: 3, lines: [93, 58] },
    { kind: "status", width: 112 },
    { kind: "head", author: 0, lines: [43], reply: 136 },
    { kind: "more", lines: [69] },
    { kind: "head", author: 1, lines: [27] },
    { kind: "more", lines: [57], tray: true },
    { kind: "more", lines: [34] },
    { kind: "day", width: 36 },
    { kind: "head", author: 2, lines: [78], topic: 72 },
    { kind: "more", lines: [96, 44] },
    { kind: "status", width: 96 },
    { kind: "head", author: 3, lines: [36], reply: 104 },
    { kind: "head", author: 0, lines: [64] },
    { kind: "more", lines: [41] },
  ];

  const NAME_PX: Record<ChatListSkeletonVariant, ReadonlyArray<number>> = {
    circle: [84, 108, 68, 96],
    dm: [96, 72, 96, 72],
    pane: [84, 108, 68, 96],
  };

  const MUTED = "bg-muted/60";

  const SCROLLING = new Set(["auto", "scroll"]);

  const scrollerOf = (node: HTMLElement): HTMLElement | null => {
    const parent = node.parentElement;
    if (parent === null) return null;

    return SCROLLING.has(getComputedStyle(parent).overflowY) ? parent : scrollerOf(parent);
  };

  const siblingsAbove = (node: Element) =>
    Array.takeWhile(
      Array.fromIterable(node.parentElement?.children ?? []),
      (child) => child !== node,
    );

  const fillScroller: Attachment<HTMLElement> = (node) => {
    const scroller = scrollerOf(node);
    if (scroller === null) return;

    const fill = () => {
      node.style.height = `${Math.max(0, scroller.clientHeight - node.offsetTop)}px`;
    };
    const observer = new ResizeObserver(fill);

    observer.observe(scroller);
    for (const sibling of siblingsAbove(node)) observer.observe(sibling);
    fill();

    return () => observer.disconnect();
  };
</script>

<script lang="ts">
  import { cn, Skeleton } from "@reintersect/ui";
  import DividerLine from "$lib/components/circleChat/primitives/DividerLine.svelte";

  interface Props {
    variant: ChatListSkeletonVariant;
    endInset?: number;
  }

  const { variant, endInset = 0 }: Props = $props();

  const names = $derived(NAME_PX[variant]);
  const topics = $derived(variant === "circle");
  const blocks = $derived(
    Array.filter(PATTERN, (block) => block.kind !== "status" || variant === "pane"),
  );
</script>

{#snippet message(block: HeadBlock | MoreBlock)}
  <div
    class={cn("shrink-0 px-4 pb-0.5", block.kind === "head" ? "pt-2" : "pt-0.5")}
    data-chat-skeleton-row="message"
  >
    {#if block.kind === "head" && block.reply !== undefined}
      <div class="relative mb-1 flex h-4 min-w-0 items-center gap-1.5 pl-11">
        <span
          class="absolute left-4 top-2 h-3 w-6 rounded-tl-md border-l-[1.5px] border-t-[1.5px] border-border"
        ></span>
        <Skeleton class="size-4 shrink-0 rounded-full" />
        <Skeleton class="h-2 w-14 shrink-0" />
        <Skeleton class={cn("h-2 min-w-0", MUTED)} style="width: {block.reply}px" />
      </div>
    {/if}

    <div class="flex gap-3">
      <div class="w-8 shrink-0">
        {#if block.kind === "head"}
          <Skeleton class="size-8 rounded-full" />
        {/if}
      </div>

      <div class="min-w-0 flex-1 text-sm">
        {#if block.kind === "head"}
          <div class="flex h-5 min-w-0 items-center gap-2">
            <Skeleton class="h-3 shrink-0" style="width: {names[block.author]}px" />
            <Skeleton class={cn("h-2 w-10 shrink-0", MUTED)} />
            {#if topics && block.topic !== undefined}
              <span class="flex min-w-0 items-center gap-1.5">
                <Skeleton class={cn("h-2 min-w-0", MUTED)} style="width: {block.topic}px" />
                <Skeleton class={cn("size-3.5 shrink-0 rounded-full", MUTED)} />
              </span>
            {/if}
          </div>
        {/if}

        {#each block.lines as width, line (line)}
          <div class="flex h-[1.5em] items-center">
            <Skeleton class="h-2.5" style="width: {width}%" />
          </div>
        {/each}

        {#if block.kind === "more" && block.tray}
          <div class="mt-1.5 w-full max-w-md">
            <div
              class="isolate grid aspect-[2/1] w-full grid-cols-2 gap-0.5 overflow-hidden rounded-xl border border-border/70 bg-border/70 bg-clip-padding"
            >
              <Skeleton class="size-full rounded-none" />
              <Skeleton class="size-full rounded-none" />
            </div>
          </div>
        {/if}
      </div>
    </div>
  </div>
{/snippet}

<div
  class="flex max-h-full flex-col justify-end overflow-clip"
  style:padding-bottom="{endInset}px"
  aria-hidden="true"
  data-chat-list-skeleton={variant}
  {@attach fillScroller}
>
  {#each blocks as block, index (index)}
    {#if block.kind === "day"}
      <DividerLine class="shrink-0" data-chat-skeleton-row="day">
        <Skeleton class={cn("h-2 shrink-0", MUTED)} style="width: {block.width}px" />
      </DividerLine>
    {:else if block.kind === "status"}
      <div class="flex shrink-0 items-center gap-3 px-4 py-1.5" data-chat-skeleton-row="status">
        <span class="flex w-8 shrink-0 justify-center">
          <Skeleton class={cn("size-3.5 rounded-full", MUTED)} />
        </span>
        <span class="flex h-5 min-w-0 items-center gap-1.5">
          <Skeleton class={cn("h-2 min-w-0", MUTED)} style="width: {block.width}px" />
          <Skeleton class={cn("h-2 w-10 shrink-0", MUTED)} />
        </span>
      </div>
    {:else}
      {@render message(block)}
    {/if}
  {/each}
</div>
