<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CallCatchUp, CallCatchUpLine } from "$lib/components/calls/types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { formatCallTimestamp } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { cn, Drawer } from "@reintersect/ui";
  import { catchUpGlyph, catchUpKindLabel } from "./catchUpGlyph";

  interface Props {
    catchUp: CallCatchUp;
    title: string;
    onOpen?: (line: CallCatchUpLine) => void;
    action?: Snippet;
    collapsed?: boolean;
  }

  const { catchUp, title, onOpen, action, collapsed = false }: Props = $props();

  const COLLAPSED_ROWS = 3;

  const titleId = $props.id();

  let expanded = $state.raw<ReadonlySet<string>>(new Set());
  let moreOpen = $state(false);

  const quiet = $derived(catchUp.headline === null && catchUp.lines.length === 0);
  const shown = $derived(
    collapsed && catchUp.lines.length > COLLAPSED_ROWS
      ? catchUp.lines.slice(0, COLLAPSED_ROWS - 1)
      : catchUp.lines,
  );
  const hidden = $derived(catchUp.lines.length - shown.length);

  const toggle = (line: CallCatchUpLine) => {
    const opening = !expanded.has(line.id);

    expanded = new Set(
      opening ? [...expanded, line.id] : [...expanded].filter((id) => id !== line.id),
    );
    if (opening) onOpen?.(line);
  };
</script>

{#snippet headline(text: string)}
  <p class="mt-1 text-[13px] font-medium leading-snug [text-wrap:pretty] first-letter:uppercase">
    {text}
  </p>
{/snippet}

{#snippet row(line: CallCatchUpLine, open: boolean)}
  {@const Glyph = catchUpGlyph(line.kind)}
  <span class="flex h-[1lh] shrink-0 items-center" aria-hidden="true">
    <Glyph class="size-3.5 text-muted-foreground" />
  </span>
  <span class={cn("min-w-0 flex-1 [text-wrap:pretty]", !open && "line-clamp-2")}>
    <span class="sr-only">{catchUpKindLabel(line.kind)}: </span>
    <span class="font-medium">{line.name}</span>
    <span class="text-foreground/80">{line.text}</span>
  </span>
  <span class="flex h-[1lh] shrink-0 items-center pl-1">
    <span class="text-[11px] leading-none text-muted-foreground tabular-nums">
      {formatCallTimestamp(line.atMs)}
    </span>
  </span>
{/snippet}

{#snippet lines(items: readonly CallCatchUpLine[], full: boolean)}
  <ol class="flex flex-col" aria-label={m.calls_catchup_lines_label()}>
    {#each items as line (line.id)}
      <li class="min-w-0">
        {#if full}
          <div class="flex min-w-0 items-start gap-2 px-1.5 py-1.5 text-[13px] leading-snug">
            {@render row(line, true)}
          </div>
        {:else}
          <button
            type="button"
            class="flex w-full min-w-0 items-start gap-2 rounded-md px-1.5 py-1 text-left text-[13px] leading-snug transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={expanded.has(line.id)}
            onclick={() => toggle(line)}
          >
            {@render row(line, expanded.has(line.id))}
          </button>
        {/if}
      </li>
    {/each}
  </ol>
{/snippet}

<section aria-labelledby={titleId} class="flex min-w-0 flex-col">
  <div class="flex items-center gap-2">
    <p
      id={titleId}
      class="min-w-0 flex-1 truncate text-[11px] font-medium leading-4 text-muted-foreground"
    >
      {title}
    </p>

    {@render action?.()}
  </div>

  {#if catchUp.headline}
    {@render headline(catchUp.headline.text)}
  {/if}

  {#if shown.length > 0}
    <div class="-mx-1.5 -mb-1 mt-2 flex flex-col">
      {@render lines(shown, false)}

      {#if hidden > 0}
        <button
          type="button"
          class="-mb-1 flex w-full items-center gap-2 rounded-md px-1.5 py-2 text-left text-[13px] font-medium leading-snug text-muted-foreground transition-colors duration-150 hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-haspopup="dialog"
          onclick={() => (moreOpen = true)}
        >
          <span class="w-3.5 shrink-0" aria-hidden="true"></span>
          <span class="flex items-center gap-0.5">
            {m.calls_catchup_see_more({ count: hidden })}
            <ChevronRight class="size-3.5" aria-hidden="true" />
          </span>
        </button>
      {/if}
    </div>
  {:else if quiet}
    <p class="mt-1 text-[13px] leading-snug text-muted-foreground">
      {catchUp.listened ? m.calls_catchup_nothing_missed() : m.calls_catchup_not_listening()}
    </p>
  {/if}
</section>

{#if hidden > 0}
  <Drawer.Root bind:open={moreOpen}>
    <Drawer.Content class="max-h-[85dvh]">
      <div
        class="flex min-h-0 flex-col overflow-y-auto px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4"
      >
        <Drawer.Title
          class="text-[11px] font-medium leading-4 tracking-normal text-muted-foreground"
        >
          {title}
        </Drawer.Title>

        {#if catchUp.headline}
          {@render headline(catchUp.headline.text)}
        {/if}

        <div class="-mx-1.5 mt-1.5">{@render lines(catchUp.lines, true)}</div>
      </div>
    </Drawer.Content>
  </Drawer.Root>
{/if}
