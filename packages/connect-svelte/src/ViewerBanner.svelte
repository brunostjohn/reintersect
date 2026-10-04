<script lang="ts">
  import type { Attachment } from "svelte/attachments";

  interface Props {
    url: string | null;
    seed: string;
  }

  const { url, seed }: Props = $props();

  let failedUrl = $state<string | null>(null);

  const src = $derived(
    url !== null && failedUrl !== url
      ? url
      : `https://avatar.vercel.sh/${encodeURIComponent(seed)}`,
  );

  const failedBeforeMount: Attachment<HTMLImageElement> = (image) => {
    if (url !== null && image.complete && image.naturalWidth === 0) failedUrl = url;
  };
</script>

<img
  {src}
  alt=""
  aria-hidden="true"
  class="h-full w-full select-none object-cover"
  draggable="false"
  loading="eager"
  onerror={() => (failedUrl = url)}
  {@attach failedBeforeMount}
>
