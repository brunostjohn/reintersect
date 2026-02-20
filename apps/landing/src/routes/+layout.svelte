<script lang="ts">
  import "@reintersect/tailwind-config/styles.css";
  import { partytownSnippet } from "@qwik.dev/partytown/integration";
  import { MetaTags } from "svelte-meta-tags";
  // import { ModeWatcher } from "mode-watcher";

  const { children } = $props();

  const title = "Reintersect";
  const description =
    "Communication software built from first principles. Circles instead of channels. Conversations instead of chats. Where ideas mature into decisions and teams stay close.";
  const url = "https://reintersect.com";
  const image = `${url}/ogImage.png`;
  const site = "@reintersect";
</script>

<MetaTags
  {title}
  {description}
  canonical={url}
  openGraph={{
    url: url,
    type: "website",
    title: title,
    description: description,
    images: [
      {
        url: image,
        width: 1200,
        height: 630,
        alt: title,
      },
    ],
    siteName: title,
  }}
  twitter={{
    creator: site,
    cardType: "summary_large_image",
    site: site,
    title: title,
    description: description,
    image: image,
    imageAlt: title,
  }}
/>

<svelte:head>
  {@html "<script>" + partytownSnippet() + "</script>"}
</svelte:head>

<!-- <ModeWatcher /> -->

{@render children()}
