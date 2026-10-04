<script lang="ts">
  import type { WebReferenceDetails } from "@reintersect/effect/schema";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { m } from "@reintersect/copy/messages";
  import { webReferenceDisplayUrl } from "@reintersect/tiptap/isomorphic";
  import { syncShimmerPhase } from "@reintersect/ui/attachments";
  import { useIsPhone } from "@reintersect/ui/isMobile";
  import { useReferenceImageUrls } from "./dataAdapter";
  import { REFERENCE_CARD_OPEN_CLASS, REFERENCE_CARD_PHONE_OPEN_CLASS } from "./visual";
  import WebImage from "./WebImage.svelte";
  import WebSiteLine from "./WebSiteLine.svelte";
  import { referenceImageLayout, referenceImageSources } from "./webImages";

  interface Props {
    web: WebReferenceDetails;
  }

  const { web }: Props = $props();

  const isPhone = useIsPhone();
  const imageUrls = useReferenceImageUrls();
  const displayUrl = $derived(webReferenceDisplayUrl(web.identifier));
  const title = $derived(web.title.trim() || displayUrl);
  const description = $derived(web.description?.trim());
  const picture = $derived.by(() => {
    if (web.crawlStatus !== "ready" || !web.image || !imageUrls) return undefined;

    const layout = referenceImageLayout(web.image);

    return {
      layout,
      sources: referenceImageSources({
        webPageId: web.webPageId,
        image: web.image,
        layout,
        linkImage: imageUrls.linkImage,
      }),
    };
  });
</script>

{#snippet openLink(cls: string, size: string)}
  <a href={web.url} target="_blank" rel="noopener noreferrer" class={cls}>
    {m.editor_references_open_link()} <ArrowUpRight class={size} aria-hidden="true" />
  </a>
{/snippet}

<div class="flex min-w-0 flex-col gap-2.5 px-4 pb-3 pt-3.5" data-crawl-status={web.crawlStatus}>
  {#if picture?.layout === "hero"}
    <WebImage sources={picture.sources} layout="hero" />
  {/if}

  <WebSiteLine details={web} />

  {#if web.crawlStatus === "failed"}
    <p class="truncate text-[13px] leading-[1.4] text-muted-foreground">{displayUrl}</p>
  {:else if web.crawlStatus === "pending"}
    <p
      class="shimmer line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground"
      {@attach syncShimmerPhase}
    >
      {title}
    </p>
  {:else}
    <div class="flex min-w-0 items-start gap-3">
      <div class="min-w-0 flex-1 space-y-1">
        <p class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground">{title}</p>
        {#if description}
          <p class="line-clamp-3 text-[13px] leading-[1.5] text-muted-foreground">{description}</p>
        {/if}
      </div>
      {#if picture?.layout === "thumb"}
        <WebImage sources={picture.sources} layout="thumb" />
      {/if}
    </div>
  {/if}

  {#if isPhone.current}
    {@render openLink(REFERENCE_CARD_PHONE_OPEN_CLASS, "size-4")}
  {:else}
    <div class="flex items-center text-xs">
      {@render openLink(REFERENCE_CARD_OPEN_CLASS, "size-3")}
    </div>
  {/if}
</div>
