<script lang="ts">
  import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import Globe from "@lucide/svelte/icons/globe";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { cn } from "@reintersect/ui";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import { faviconSrc, faviconSrcset } from "./webImages";

  interface Props {
    attrs: ExternalReferenceAttrs;
    details?: ExternalReferenceDetails;
    fetching?: boolean;
    class?: string;
  }

  const { attrs, details, fetching = false, class: className }: Props = $props();

  const registered = $derived(referenceProviders[attrs.provider]);
  const ChipIcon = $derived(registered.ChipIcon);
  const Icon = $derived(registered.Icon);
  const favicon = $derived(details?.provider === "web" ? details.favicon : null);
  const faviconOptions = $derived(favicon ? { faviconId: favicon.id, iconKey: favicon.key } : null);
  const src = $derived(faviconOptions ? faviconSrc({ ...faviconOptions, size: 32 }) : undefined);

  let failedSrc = $state<string>();
</script>

<span
  class={cn(
    "flex size-4 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-3.5",
    className,
  )}
>
  {#if fetching}
    <LoaderCircle class="motion-safe:animate-spin" aria-hidden="true" />
  {:else if ChipIcon}
    <ChipIcon {attrs} {details} />
  {:else if attrs.provider === "web" && faviconOptions && src && failedSrc !== src}
    <img
      {src}
      srcset={faviconSrcset(faviconOptions)}
      alt=""
      width="14"
      height="14"
      loading="lazy"
      decoding="async"
      class="size-3.5 rounded-[3px]"
      onerror={() => {
        failedSrc = src;
      }}
    >
  {:else if attrs.provider === "web" && faviconOptions}
    <Globe aria-hidden="true" />
  {:else}
    <Icon />
  {/if}
</span>
