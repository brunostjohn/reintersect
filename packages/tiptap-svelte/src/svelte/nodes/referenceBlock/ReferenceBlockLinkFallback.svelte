<script lang="ts">
  import type { WebReferenceDetails } from "@reintersect/effect/schema";
  import { useReferenceImageUrls } from "#svelte/nodes/externalReference/dataAdapter.ts";

  interface Props {
    web: WebReferenceDetails;
  }

  const { web }: Props = $props();

  const faviconUrl = useReferenceImageUrls()?.favicon;
  const icon = $derived(
    web.favicon && faviconUrl
      ? faviconUrl({ faviconId: web.favicon.id, iconKey: web.favicon.key, size: 32 })
      : undefined,
  );

  let failedIcon = $state<string>();
</script>

<a
  href={web.url}
  target="_blank"
  rel="noopener noreferrer"
  class="notiptap inline-flex max-w-full items-center gap-1.5 break-all text-foreground underline underline-offset-2"
  data-reference-block-state="link"
>
  {#if icon && failedIcon !== icon}
    <img
      src={icon}
      alt=""
      width="14"
      height="14"
      loading="lazy"
      decoding="async"
      class="size-3.5 shrink-0 rounded-[3px]"
      onerror={() => {
        failedIcon = icon;
      }}
    >
  {/if}
  <span class="min-w-0">{web.title.trim() || web.url}</span>
</a>
