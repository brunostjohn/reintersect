<script lang="ts">
  import { pwaAssetsHead } from "virtual:pwa-assets/head";
  import { pwaInfo } from "virtual:pwa-info";
  import { partytownSnippet } from "@qwik.dev/partytown/integration";

  const ptSnippet = partytownSnippet({});

  const webManifest = $derived(pwaInfo ? pwaInfo.webManifest.linkTag : "");
</script>

<svelte:head>
  <!-- i18n-ignore: inline partytown script markup -->
  {@html '<script>' + ptSnippet + '</script>'}
  {@html webManifest}
  {#if pwaAssetsHead.themeColor}
    <meta name="theme-color" content={pwaAssetsHead.themeColor.content}>
  {/if}
  {#each pwaAssetsHead.links as link}
    <link {...link}>
  {/each}
</svelte:head>
