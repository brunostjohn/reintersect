<script module lang="ts">
  const ROW =
    "flex items-start gap-x-3 py-1.5 text-left transition-colors max-sm:flex-wrap max-sm:gap-y-0.5";
</script>

<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { MEMORY_KIND_WORDS, REPOSITORY_MEMORY } from "./content";
</script>

<div class="bento-inset">
  <section class="rounded-md border border-border/70 bg-muted/20 p-3">
    <p class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <span class="inline-flex shrink-0" data-bento-pulse>
        <Icon id="brain" class="size-3.5 shrink-0" />
      </span>
      <span class="font-medium">{REPOSITORY_MEMORY.fromMemory}</span>
      <span>·</span>
      <span class="min-w-0 truncate font-mono">{REPOSITORY_MEMORY.repository}</span>
    </p>

    <p class="mt-4 line-clamp-3 text-[13px] leading-snug text-foreground">
      {REPOSITORY_MEMORY.narrative}
    </p>

    <ul class="mt-3.5 divide-y divide-border/60">
      {#each REPOSITORY_MEMORY.facts as fact, index (fact.id)}
        <li class="min-w-0" data-bento-flash style:--i={index}>
          <div class={ROW} data-memory-row>
            <span class="w-[68px] shrink-0 text-[11px] leading-5 text-muted-foreground">
              {MEMORY_KIND_WORDS[fact.kind]}
            </span>
            <span
              class="line-clamp-2 min-w-0 flex-1 text-[13px] leading-5 max-sm:order-last max-sm:basis-full"
              data-memory-text
            >
              {fact.text}
            </span>
            <span
              class="shrink-0 text-[11px] leading-5 tabular-nums text-muted-foreground max-sm:ml-auto"
              data-memory-date
            >
              {fact.recorded}
            </span>
            <span class="size-3.5 shrink-0"></span>
          </div>
        </li>
      {/each}
    </ul>

    <p class="mt-3.5 truncate text-[11px] text-muted-foreground">
      {REPOSITORY_MEMORY.lastChangeLabel}
      <span class="underline decoration-border underline-offset-2">
        {REPOSITORY_MEMORY.lastChange}
      </span>
    </p>
  </section>
</div>
