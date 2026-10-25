<script module lang="ts">
  const ROW =
    "grid min-h-9 grid-cols-[minmax(0,1fr)_2.25rem] items-center gap-x-2 rounded-md py-1 pe-1 ps-2";

  const TEXT = "flex min-w-0 items-start gap-1.5 text-[13px] leading-5 text-foreground/85";

  const META = "mt-0.5 flex min-w-0 items-center gap-1.5 ps-[1.375rem] text-[11px] leading-4";

  const MENU =
    "row-span-2 flex size-7 items-center justify-center justify-self-center rounded-full text-muted-foreground";

  const TOOLBAR_ICON = "flex size-8 shrink-0 items-center justify-center rounded-md";
</script>

<script lang="ts">
  import type { AppLogLine } from "./content";
  import Icon from "$lib/components/Icon.svelte";
  import { WEBHOOK_MOMENT } from "./content";
  import "./moments.css";

  const { toolbar, stream, topic, events, arriving } = WEBHOOK_MOMENT;
</script>

{#snippet row(line: AppLogLine, index: number)}
  <div class={ROW}>
    <span class={TEXT}>
      <span class="flex h-5 w-4 shrink-0 items-center">
        <span
          class="flex size-4 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted"
        >
          <Icon id="blocks" size={8} class="size-2 text-muted-foreground" />
        </span>
      </span>
      <span class="line-clamp-2 min-w-0 flex-1 break-words">
        {#if index === 0}
          <span class="me-1 font-medium text-foreground">{stream}</span>
        {/if}
        {line.text}
      </span>
    </span>
    <span class={MENU} aria-hidden="true">
      <Icon id="ellipsis" size={16} class="size-4" />
    </span>
    <span class={META}>
      <span class="shrink-0 tabular-nums text-muted-foreground">{line.time}</span>
      {#if index === 0}
        <span class="shrink-0 text-muted-foreground" aria-hidden="true">·</span>
        <span class="min-w-0 truncate text-xs font-medium leading-none text-muted-foreground">
          {topic}
        </span>
      {/if}
    </span>
  </div>
{/snippet}

<div class="flex h-full flex-col">
  <div class="shrink-0 px-3 pb-1 pt-3">
    <div class="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-2">
      <span
        class="-ms-1.5 flex h-8 min-w-0 shrink items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-muted-foreground"
      >
        <span class="truncate">{toolbar.filter}</span>
        <Icon id="chevron-down" size={14} class="size-3.5 shrink-0" />
      </span>
      <span class="ms-auto flex shrink-0 items-center gap-1.5">
        <span class="{TOOLBAR_ICON} text-foreground">
          <Icon id="bell" size={15} class="size-[15px]" />
        </span>
        <span class="{TOOLBAR_ICON} text-muted-foreground">
          <Icon id="plus" size={16} class="size-4" />
        </span>
      </span>
      <span
        class="order-last flex h-8 w-full items-center gap-1.5 rounded-md border border-border/70 px-3 text-[13px] text-muted-foreground"
      >
        <Icon id="search" size={14} class="size-3.5 shrink-0" />
        {toolbar.search}
      </span>
    </div>
  </div>

  <div class="flex min-h-0 flex-1 flex-col justify-end overflow-hidden px-2 pb-2">
    {#each events as line, index (line.id)}
      {@render row(line, index)}
    {/each}
    <div data-int-rise style:--int-delay="380ms">
      {@render row(arriving, events.length)}
    </div>
  </div>
</div>
