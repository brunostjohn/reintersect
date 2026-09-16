<script lang="ts">
  import geistLatinUrl from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
  import { JsonLd, MetaTags } from "svelte-meta-tags";
  import { errorMetaTags, HOMEPAGE_MARKDOWN_URL, HOMEPAGE_META_TAGS, SITE_JSON_LD } from "$lib/seo";

  interface Props {
    pathname: string;
    status: number;
  }

  const { pathname, status }: Props = $props();

  const indexable = $derived(status < 400 && pathname === "/");
  const metaTags = $derived(indexable ? HOMEPAGE_META_TAGS : errorMetaTags(status));
</script>

<MetaTags {...metaTags} />

{#if indexable}
  <JsonLd schema={SITE_JSON_LD} />
{/if}

<svelte:head>
  <link rel="preload" as="font" type="font/woff2" crossorigin="anonymous" href={geistLatinUrl}>

  {#if indexable}
    <link rel="alternate" type="text/markdown" href={HOMEPAGE_MARKDOWN_URL}>
    <link rel="describedby" href="/llms.txt">
  {/if}
</svelte:head>
