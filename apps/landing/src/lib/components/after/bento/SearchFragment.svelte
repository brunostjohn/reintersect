<script module lang="ts">
  const ROW =
    "relative flex min-h-14 cursor-default select-none items-center gap-3 rounded-lg px-3 py-2 text-sm outline-none [&_svg]:size-4 [&_svg]:shrink-0";

  const LEADING =
    "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted/50 text-muted-foreground ring-1 ring-inset ring-card-foreground/10";

  const TITLE = "truncate text-sm font-medium leading-5 text-primary";

  const CONTEXT = "truncate text-xs leading-4 text-muted-foreground";
</script>

<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { SEARCH } from "./content";
</script>

<div class="relative h-full overflow-hidden bg-background">
  <div class="absolute inset-0 bg-black/80"></div>

  <div
    class="absolute inset-x-4 top-3 overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground text-primary shadow-lg"
  >
    <div class="flex min-h-0 flex-col bg-primary-foreground text-primary">
      <div class="flex w-full shrink-0 items-center gap-3 border-b border-card-foreground/10 px-4">
        <Icon id="search" size={20} class="size-5 shrink-0 text-muted-foreground" />
        <span class="flex h-14 w-full min-w-0 items-center text-base">
          <span class="truncate">{SEARCH.query}</span>
          <span class="bento-caret" data-bento-caret></span>
        </span>
      </div>

      <div
        class="flex w-full shrink-0 items-center gap-1 overflow-hidden border-b border-card-foreground/10 px-3 py-1.5"
      >
        {#each SEARCH.categories as category, index (category)}
          <span
            class={[
              "relative flex h-8 shrink-0 items-center rounded-md px-2.5 text-sm",
              index === 0 ? "text-primary" : "text-muted-foreground",
            ]}
          >
            {#if index === 0}
              <span class="absolute inset-0 rounded-md bg-muted/50"></span>
            {/if}
            <span class="relative">{category}</span>
          </span>
        {/each}
      </div>

      <div class="relative min-h-0 p-2">
        <div class="absolute inset-x-2 top-2 h-14 rounded-lg bg-muted/50" data-bento-cursor></div>
        <div class={[ROW, "text-primary"]}>
          <span class={LEADING}><Icon id="gavel" size={16} /></span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class={TITLE}>{SEARCH.decision.title}</span>
            <span class={CONTEXT}>{SEARCH.decision.context}</span>
          </span>
        </div>

        <div class={ROW}>
          <span class={LEADING}>
            <Icon id="file-spreadsheet" size={16} class="text-[#4ade80]" />
          </span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class={TITLE}>
              <span class="flex min-w-0 items-center">
                <span class="truncate">{SEARCH.file.title}</span>
                <span
                  class="ml-1.5 inline-block shrink-0 whitespace-nowrap rounded-[5px] bg-[#4ade80]/15 px-[5px] py-px text-[10px] font-bold uppercase leading-[1.4] tracking-[0.04em] text-[#4ade80]"
                  >{SEARCH.file.extension}</span
                >
              </span>
            </span>
            <span class={CONTEXT}>
              <span class="font-medium">{SEARCH.file.part}</span>
              <span>·</span>
              {SEARCH.file.excerpt}
              <span>·</span>
              {SEARCH.file.circle}
            </span>
          </span>
        </div>

        <div class={ROW}>
          <span class={LEADING}><Icon id="phone" size={16} /></span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class={TITLE}>{SEARCH.call.title}</span>
            <span class={CONTEXT}>{SEARCH.call.context}</span>
          </span>
        </div>
      </div>
    </div>
  </div>
</div>
