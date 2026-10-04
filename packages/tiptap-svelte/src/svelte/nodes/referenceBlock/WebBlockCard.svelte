<script lang="ts">
  import type { WebReferenceDetails } from "@reintersect/effect/schema";
  import type { ConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
  import type { EmbedMenu } from "#svelte/nodes/referenceBlock/embed/types.ts";
  import type { ReferenceContextData } from "./types";
  import { useReferenceImageUrls } from "#svelte/nodes/externalReference/dataAdapter.ts";
  import ReferenceGlyph from "#svelte/nodes/externalReference/ReferenceGlyph.svelte";
  import WebImage from "#svelte/nodes/externalReference/WebImage.svelte";
  import { webBlockPicture } from "#svelte/nodes/externalReference/webImages.ts";
  import ReferenceBlockTitle from "./ReferenceBlockTitle.svelte";
  import ReferenceWhy from "./ReferenceWhy.svelte";

  interface Props {
    reference: ConnectorReference;
    details: WebReferenceDetails;
    context: ReferenceContextData | undefined;
    menu?: EmbedMenu;
  }

  const { reference, details, context, menu }: Props = $props();

  const imageUrls = useReferenceImageUrls();
  const picture = $derived(imageUrls ? webBlockPicture(details, imageUrls.linkImage) : undefined);
  const title = $derived(
    reference.recordTitle || reference.attrs.title || details.title || details.host,
  );
  const line = $derived(context?.status === "ready" && context.line ? context : undefined);
  const quote = $derived(line?.quote?.trim() || undefined);
  const description = $derived(details.description?.trim() || undefined);
</script>

<div class="flex flex-col @md:flex-row @md:items-stretch" data-web-card>
  {#if picture}
    <div class="shrink-0 @md:w-[48%] @md:max-w-[336px]" data-reference-block-aside>
      <WebImage sources={picture.sources} layout="cover" />
    </div>
  {/if}
  <div class="min-w-0 flex-1 px-4 pb-4 pt-3.5">
    <div class="flex items-start gap-2">
      <div class="min-w-0 flex-1">
        <ReferenceBlockTitle {title} href={details.url ?? reference.attrs.url} inset={false} />
        <div
          class="mt-1 flex min-w-0 items-center gap-1.5 text-[12.5px] leading-[1.4] text-muted-foreground"
        >
          <ReferenceGlyph attrs={reference.attrs} {details} fetching={reference.fetching} />
          <span class="min-w-0 truncate">{details.host}</span>
        </div>
      </div>
      {@render menu?.(undefined)}
    </div>
    {#if line}
      <div class="mt-3">
        <ReferenceWhy context={line} {quote} />
      </div>
    {:else if description}
      <p class="mt-2 line-clamp-3 text-[13px] leading-[1.5] text-muted-foreground">{description}</p>
    {/if}
  </div>
</div>
