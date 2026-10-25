<script module lang="ts">
  import type { LucideIconId } from "$lib/components/Icon.svelte";

  const ACTION_ICONS: readonly LucideIconId[] = ["paperclip", "smile-plus"];

  const SEND_ALPHA_REST = 0.7;
</script>

<script lang="ts">
  import type { ComposerDisplay } from "$lib/components/replica/types";
  import Icon from "$lib/components/Icon.svelte";
  import GifGlyph from "$lib/components/replica/base/GifGlyph.svelte";
  import { clamp01, lerp } from "$lib/components/replica/base/motion";
  import { TARGETS } from "$lib/components/replica/targets";

  interface Props {
    display: ComposerDisplay;
    compact: boolean;
  }

  const { display, compact }: Props = $props();

  const typing = $derived(display.text.length > 0);
  const press = $derived(Math.sin(Math.PI * clamp01(display.sendPress)));
  const sendStyle = $derived(
    `background-color: rgb(144 104 247 / ${lerp([SEND_ALPHA_REST, 1], press)}); transform: scale(${lerp([1, 0.92], press)}); opacity: ${typing ? 1 : 0.5};`,
  );
  const actionClass = $derived(
    compact
      ? "inline-flex size-9 items-center justify-center rounded-full text-muted-foreground"
      : "inline-flex size-8 items-center justify-center rounded-full text-muted-foreground",
  );
</script>

<section
  class={[
    "relative w-full shrink-0 pb-[max(0.75rem,var(--viewport-safe-bottom,0px))] pt-2",
    compact ? "px-2" : "px-4",
  ]}
  data-chat-composer=""
>
  <div class="relative h-0"></div>
  <div
    class={[
      "relative w-full min-w-0 rounded-3xl border border-muted-foreground/15 bg-[color-mix(in_srgb,hsl(var(--muted))_35%,hsl(var(--background)))] p-1",
      typing && !compact && "border-muted-foreground/30",
    ]}
    data-demo={TARGETS.composer}
  >
    <div class={["relative overflow-hidden", compact ? "max-h-40" : "max-h-[min(40dvh,20rem)]"]}>
      <div class="px-3 pb-1.5 pt-2 text-base leading-[1.65]">
        {#if typing}
          <p
            class="break-words text-foreground after:ml-px after:inline-block after:h-[1.15em] after:w-px after:translate-y-[0.2em] after:bg-foreground after:content-['']"
          >
            {display.text}
          </p>
        {:else}
          <p class="truncate text-muted-foreground">{display.placeholder}</p>
        {/if}
      </div>
    </div>

    <div class="flex w-full items-center gap-1 px-1 pb-1">
      <div class="flex min-w-0 flex-1 items-center gap-0.5">
        {#each ACTION_ICONS as icon (icon)}
          <span class={actionClass}><Icon id={icon} size={16} /></span>
        {/each}
        <span class={actionClass}><GifGlyph size={16} /></span>
      </div>

      {#if !compact}
        <p class="min-w-0 truncate text-[11px] text-muted-foreground"></p>
      {/if}

      <span
        class="ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white"
        style={sendStyle}
        data-demo={TARGETS.composerSend}
      >
        <Icon id="arrow-up" size={16} />
      </span>
    </div>
  </div>
  <div class="px-4 pt-1.5"></div>
</section>
