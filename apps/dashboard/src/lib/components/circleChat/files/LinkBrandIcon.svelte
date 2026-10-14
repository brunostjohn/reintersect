<script module lang="ts">
  const X_MARK =
    "M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z";

  const YOUTUBE_MARK =
    "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z";
</script>

<script lang="ts">
  import type { LinkBrand, LinkFavicon } from "./linksModel";
  import Globe from "@lucide/svelte/icons/globe";
  import GithubIcon from "$lib/components/ui/settings/parts/organisation/integrations/GithubIcon.svelte";
  import LinearIcon from "$lib/components/ui/settings/parts/organisation/integrations/LinearIcon.svelte";

  interface Props {
    brand: LinkBrand;
    favicon: LinkFavicon | null;
  }

  const { brand, favicon }: Props = $props();

  let faviconFailed = $state(false);
</script>

<span
  class="flex size-5 shrink-0 items-center justify-center text-foreground"
  aria-hidden="true"
  data-link-brand={brand}
>
  {#if brand === "github"}
    <GithubIcon class="size-4" />
  {:else if brand === "x"}
    <svg viewBox="0 0 24 24" class="size-3.5 fill-current" focusable="false" aria-hidden="true">
      <path d={X_MARK} />
    </svg>
  {:else if brand === "linear"}
    <LinearIcon class="size-4" />
  {:else if brand === "youtube"}
    <svg viewBox="0 0 24 24" class="size-4 fill-[#ff0000]" focusable="false" aria-hidden="true">
      <path d={YOUTUBE_MARK} />
    </svg>
  {:else if brand === "figma"}
    <svg viewBox="0 0 38 57" class="h-4 w-auto" fill="none" focusable="false" aria-hidden="true">
      <path d="M19 28.5a9.5 9.5 0 1 1 19 0 9.5 9.5 0 0 1-19 0z" fill="#1abcfe" />
      <path d="M0 47.5A9.5 9.5 0 0 1 9.5 38H19v9.5a9.5 9.5 0 1 1-19 0z" fill="#0acf83" />
      <path d="M19 0v19h9.5a9.5 9.5 0 1 0 0-19H19z" fill="#ff7262" />
      <path d="M0 9.5A9.5 9.5 0 0 0 9.5 19H19V0H9.5A9.5 9.5 0 0 0 0 9.5z" fill="#f24e1e" />
      <path d="M0 28.5A9.5 9.5 0 0 0 9.5 38H19V19H9.5A9.5 9.5 0 0 0 0 28.5z" fill="#a259ff" />
    </svg>
  {:else if favicon !== null && !faviconFailed}
    <img
      src={favicon.src}
      srcset={favicon.srcset}
      alt=""
      width="16"
      height="16"
      loading="lazy"
      decoding="async"
      class="size-4 rounded-[3px] object-contain"
      onerror={() => (faviconFailed = true)}
    >
  {:else}
    <Globe class="size-4 text-muted-foreground" />
  {/if}
</span>
