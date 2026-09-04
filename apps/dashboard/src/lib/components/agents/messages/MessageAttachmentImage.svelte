<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import ImageOffIcon from "@lucide/svelte/icons/image-off";
  import { agentAttachmentContentUrl } from "$lib/effect";

  interface Props {
    view: MessageAttachmentView;
    onopen: (tile: HTMLElement) => void;
    ondownload: () => void;
    onsettled?: (fileUploadId: string) => void;
  }

  const { view, onopen, ondownload, onsettled }: Props = $props();

  let loaded = $state(false);
  let failed = $state(false);

  const contentUrl = $derived(agentAttachmentContentUrl(view.fileUploadId));
  const source = $derived(view.previewUrl ?? (view.downloadable ? contentUrl : undefined));

  $effect(() => {
    if (view.previewUrl === undefined || !view.downloadable) return;

    const probe = new Image();

    probe.src = contentUrl;

    void Promise.resolve()
      .then(() => probe.decode())
      .then(
        () => onsettled?.(view.fileUploadId),
        () => undefined,
      );
  });

  const trackLoad: Attachment<HTMLImageElement> = (image) => {
    const settle = () => (loaded = true);

    if (image.complete && image.naturalWidth > 0) settle();

    image.addEventListener("load", settle);

    return () => image.removeEventListener("load", settle);
  };
</script>

<div class="group/attachment relative">
  <button
    type="button"
    title={view.fileName}
    aria-label={`View ${view.fileName}`}
    class="border-border/70 bg-muted/45 focus-visible:ring-ring relative block size-16 cursor-zoom-in overflow-hidden rounded-xl border focus-visible:ring-2 focus-visible:outline-none"
    onclick={(event) => onopen(event.currentTarget)}
  >
    {#if failed}
      <span
        role="img"
        aria-label={view.fileName}
        class="text-muted-foreground grid size-full place-items-center"
      >
        <ImageOffIcon class="size-5" />
      </span>
    {:else}
      {#if !loaded}
        <span class="bg-muted shimmer-block absolute inset-0" aria-hidden="true"></span>
      {/if}

      {#if source !== undefined}
        <img
          src={source}
          alt={view.fileName}
          loading="lazy"
          decoding="async"
          draggable="false"
          class="size-full object-cover"
          onerror={() => (failed = true)}
          {@attach trackLoad}
        >
      {/if}
    {/if}
  </button>

  {#if view.downloadable}
    <button
      type="button"
      aria-label={`Download ${view.fileName}`}
      class="bg-primary text-primary-foreground focus-visible:ring-ring absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full opacity-0 shadow-sm transition-opacity group-hover/attachment:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:outline-none [@media(hover:none)]:opacity-100"
      onclick={ondownload}
    >
      <DownloadIcon class="size-3" />
    </button>
  {/if}
</div>
