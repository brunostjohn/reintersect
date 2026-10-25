<script lang="ts">
  import geistLatinUrl from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
  import { JsonLd, MetaTags } from "svelte-meta-tags";
  import { errorMetaTags, routeHead } from "$lib/seo";

  interface Props {
    pathname: string;
    status: number;
  }

  const { pathname, status }: Props = $props();

  const head = $derived(status < 400 ? routeHead(pathname) : undefined);
  const metaTags = $derived(head?.metaTags ?? errorMetaTags(status));
</script>

<MetaTags {...metaTags} />

{#if head}
  <JsonLd schema={head.jsonLd} />
{/if}

<svelte:head>
  <link rel="preload" as="font" type="font/woff2" crossorigin="anonymous" href={geistLatinUrl}>

  {#if head}
    <link rel="alternate" type="text/markdown" href={head.markdownUrl}>
    <link rel="describedby" href="/llms.txt">
  {/if}
</svelte:head>
