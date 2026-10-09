<script lang="ts">
  import VideoIcon from "@lucide/svelte/icons/video";
  import { stringAttr } from "@reintersect/agent-markdown-svelte";
  import { m } from "@reintersect/copy/messages";
  import { useVideoAdapter } from "@reintersect/tiptap-svelte/adapters";

  interface Props {
    props: { readonly [name: string]: unknown };
  }

  const { props: attributes }: Props = $props();

  const videos = useVideoAdapter();

  const assetId = $derived(stringAttr(attributes.assetId));
  const poster = $derived(assetId === undefined ? undefined : videos?.posterSources(assetId).at(0));
</script>

{#if poster !== undefined}
  <figure class="relative my-3 overflow-hidden rounded-lg border bg-muted">
    <img
      src={poster}
      alt=""
      loading="lazy"
      decoding="async"
      class="aspect-video w-full object-cover"
    >
    <figcaption
      class="absolute bottom-2 left-2 inline-flex h-6 items-center gap-1 rounded-md bg-background/85 px-1.5 text-xs font-medium text-foreground backdrop-blur-sm"
    >
      <VideoIcon class="size-3.5" aria-hidden="true" />
      {m.public_links_viewer_video()}
    </figcaption>
  </figure>
{/if}
