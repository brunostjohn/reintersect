<script module lang="ts">
  const failedSrcsets = new Set<string>();
</script>

<script lang="ts">
  interface Props {
    src?: string;
    srcset?: string;
    sizes: string;
    name: string;
    muted?: boolean;
    class?: string;
    style?: string;
  }

  const { src, srcset, sizes, name, muted = false, class: className, style }: Props = $props();

  let droppedSrcset = $state<string | null>(null);
  let failedSrc = $state<string | null>(null);
  const srcsetDropped = $derived(
    srcset !== undefined && (droppedSrcset === srcset || failedSrcsets.has(srcset)),
  );
  const appliedSrcset = $derived(srcsetDropped ? undefined : srcset);
  const hasSource = $derived(
    appliedSrcset !== undefined || (src !== undefined && failedSrc !== src),
  );

  const handleError = () => {
    if (appliedSrcset !== undefined) {
      failedSrcsets.add(appliedSrcset);
      droppedSrcset = appliedSrcset;
      return;
    }

    failedSrc = src ?? null;
  };
</script>

<span class={["custom-emoji", className]} class:custom-emoji-muted={muted} {style}>
  {#if hasSource}
    <img
      {src}
      srcset={appliedSrcset}
      {sizes}
      alt={`:${name}:`}
      draggable="false"
      loading="lazy"
      decoding="async"
      onerror={handleError}
    >
  {/if}
</span>

<style>
  .custom-emoji {
    display: inline-block;
    width: var(--emoji-size, 1.375em);
    height: var(--emoji-size, 1.375em);
    vertical-align: -0.3em;
  }

  .custom-emoji > img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .custom-emoji-muted {
    opacity: 0.5;
    filter: grayscale(1);
  }
</style>
