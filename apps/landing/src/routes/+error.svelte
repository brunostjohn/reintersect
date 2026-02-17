<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { MetaTags } from "svelte-meta-tags";
  import { page } from "$app/state";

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

<main class="h-full w-full">
  {#if page.status === 404}
    <div class="flex h-full flex-col items-center justify-center">
      <h1 class="mb-2 text-4xl font-bold font-serif">We couldn't find what you're looking for.</h1>
      <Button href="/" variant="link">Go back to the homepage</Button>
    </div>
  {:else}
    <div class="flex h-full flex-col items-center justify-center">
      <h1 class="text-4xl font-bold font-serif">Something didn't work as expected.</h1>
      <p class="text-lg">Please try again later.</p>
    </div>
  {/if}
</main>
