<script module lang="ts">
  import { IMPORT_CHANNELS, IMPORT_REMEMBERING } from "./content";

  const PROGRESS_OFFSET = 100 - (100 * IMPORT_REMEMBERING.done) / IMPORT_REMEMBERING.planned;
</script>

<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import SlackGlyph from "$lib/components/replica/base/SlackGlyph.svelte";
  import { WORKSPACE } from "$lib/story/fixtures";
</script>

<div class="bento-inset relative flex h-full flex-col justify-center" data-bento-import>
  <div class="pointer-events-none absolute inset-x-0 bottom-0 flex justify-around px-8">
    {#each IMPORT_CHANNELS as channel, index (channel)}
      <span
        class="inline-flex h-6 items-center gap-1.5 rounded-full border border-border bg-background px-2 text-xs text-muted-foreground"
        data-bento-rise
        style:--i={index}
      >
        <SlackGlyph class="size-3 shrink-0" />
        {channel}
      </span>
    {/each}
  </div>
  <section
    class="relative flex flex-col gap-4 rounded-xl border border-border/70 bg-background p-4 sm:p-5"
  >
    <header class="flex items-center justify-between gap-4">
      <div class="flex min-w-0 items-center gap-2.5">
        <enhanced:img
          src={WORKSPACE.logo}
          sizes="20px"
          alt=""
          class="size-5 shrink-0 rounded-[5px] border border-border/70 object-cover"
        />
        <p class="truncate text-base font-semibold leading-tight tracking-[-0.01em]">
          {IMPORT_REMEMBERING.title}
        </p>
      </div>
      <span
        class="-mr-1.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground"
      >
        <Icon id="ellipsis" class="size-4" />
      </span>
    </header>

    <div class="flex flex-col gap-2.5">
      <p class="text-pretty text-[13px] leading-5 text-muted-foreground tabular-nums">
        {IMPORT_REMEMBERING.progress}
      </p>
      <div class="relative h-1 w-full overflow-hidden rounded-full bg-muted">
        <div
          class="relative h-full w-full flex-1 overflow-hidden bg-primary"
          style:transform="translateX(-{PROGRESS_OFFSET}%)"
        >
          <div class="bento-sheen" data-bento-sheen></div>
        </div>
      </div>
    </div>
  </section>
</div>
