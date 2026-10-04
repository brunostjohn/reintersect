<script lang="ts">
  import type { WebReferenceDetails } from "@reintersect/effect/schema";
  import Globe from "@lucide/svelte/icons/globe";
  import { cn } from "@reintersect/ui/utils";
  import { useReferenceImageUrls } from "./dataAdapter";
  import { referenceDateLabel } from "./referenceFormats";
  import { faviconSrcset } from "./webImages";

  interface Props {
    details: WebReferenceDetails;
    class?: string;
  }

  const { details, class: className }: Props = $props();

  const faviconUrl = useReferenceImageUrls()?.favicon;

  let faviconFailed = $state(false);

  const favicon = $derived(
    details.favicon && !faviconFailed
      ? { faviconId: details.favicon.id, iconKey: details.favicon.key }
      : undefined,
  );
  const site = $derived(details.siteName?.trim() || details.host);
  const published = $derived(referenceDateLabel(details.publishedAt));
</script>

<p
  class={cn(
    "flex min-w-0 items-center gap-1.5 text-[13px] leading-[1.4] text-muted-foreground",
    className,
  )}
>
  {#if favicon && faviconUrl}
    <img
      src={faviconUrl({ ...favicon, size: 32 })}
      srcset={faviconSrcset(favicon, faviconUrl)}
      alt=""
      width="14"
      height="14"
      decoding="async"
      class="size-3.5 shrink-0 rounded-sm"
      onerror={() => (faviconFailed = true)}
    >
  {:else}
    <Globe class="size-3.5 shrink-0" aria-hidden="true" />
  {/if}
  <span class="min-w-0 truncate">{site}</span>
  {#if published}
    <span class="shrink-0 whitespace-nowrap">· {published}</span>
  {/if}
</p>
