<script module lang="ts">
  const ACTION_CLASS =
    "inline-flex size-8 items-center justify-center rounded-full text-muted-foreground max-md:size-9";
</script>

<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import GifGlyph from "$lib/components/replica/base/GifGlyph.svelte";
</script>

<section class="relative w-full shrink-0 px-2 pb-3 pt-2 sm:px-4">
  <div
    class="relative w-full min-w-0 rounded-3xl border border-muted-foreground/15 bg-[color-mix(in_srgb,hsl(var(--muted))_35%,hsl(var(--background)))] p-1"
  >
    <div class="relative overflow-hidden">
      <p class="px-3 pb-1.5 pt-2 text-base leading-[1.65] text-muted-foreground">
        Reply in this conversation
      </p>
    </div>

    <div class="flex w-full items-center gap-1 px-1 pb-1">
      <div class="flex min-w-0 flex-1 items-center gap-0.5">
        <span class={ACTION_CLASS}><Icon id="paperclip" size={16} class="size-4" /></span>
        <span class={ACTION_CLASS}><Icon id="smile-plus" size={16} class="size-4" /></span>
        <span class={ACTION_CLASS}><GifGlyph size={16} class="size-4" /></span>
      </div>

      <p class="min-w-0 truncate text-[11px] text-muted-foreground max-md:hidden"></p>

      <span
        class="ml-auto inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand-500/70 text-white opacity-50"
      >
        <Icon id="arrow-up" size={16} class="size-4" />
      </span>
    </div>
  </div>
  <div class="px-4 pt-1.5"></div>
</section>
