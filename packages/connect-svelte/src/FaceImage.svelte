<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    src: string | null | undefined;
    label?: string;
    sizes?: string;
    class?: string;
    fallback: Snippet;
  }

  const { src, label, sizes, class: className, fallback }: Props = $props();

  let failedSrc = $state<string | null>(null);
  let loadedSrc = $state<string | null>(null);

  const imageSrc = $derived(src && src !== failedSrc ? src : null);
  const fallbackVisible = $derived(imageSrc === null || loadedSrc !== imageSrc);
  const faceClass = $derived(
    cn(
      "relative isolate flex size-10 shrink-0 select-none overflow-hidden rounded-full ring-1 ring-[color:var(--avatar-ring)] [--avatar-ring:rgb(0_0_0/0.1)] dark:[--avatar-ring:rgb(255_255_255/0.15)]",
      className,
    ),
  );
  const face = $derived(imageSrc === null ? "fallback" : "image");
</script>

{#snippet layers()}
  {#if fallbackVisible}
    <span class="absolute inset-0 flex rounded-[inherit]">{@render fallback()}</span>
  {/if}
  {#if imageSrc !== null}
    <img
      src={imageSrc}
      alt=""
      {sizes}
      decoding="async"
      draggable="false"
      class="relative aspect-square size-full rounded-[inherit] object-cover"
      onload={() => (loadedSrc = imageSrc)}
      onerror={() => (failedSrc = imageSrc)}
    >
  {/if}
{/snippet}

{#if label === undefined}
  <span aria-hidden="true" class={faceClass} data-face={face}>{@render layers()}</span>
{:else}
  <span role="img" aria-label={label} class={faceClass} data-face={face}> {@render layers()} </span>
{/if}
