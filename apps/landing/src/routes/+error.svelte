<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { MetaTags } from "svelte-meta-tags";
  import { page } from "$app/state";
</script>

<MetaTags
  title="Reintersect"
  description="Reintersect is the first collaboration hub that lets you focus on scaling your teams, not processes."
  canonical="https://reintersect.com"
  openGraph={{
    url: "https://reintersect.com",
    title: "Reintersect",
    description:
      "Reintersect is the first collaboration hub that lets you focus on scaling your teams, not processes.",
    images: [
      {
        url: "https://reintersect.com/ogImage.png",
        width: 1200,
        height: 630,
        alt: "Reintersect",
      },
    ],
    siteName: "Reintersect",
  }}
  twitter={{
    creator: "@reintersect",
    cardType: "summary_large_image",
    site: "@reintersect",
    title: "Reintersect",
    description:
      "Reintersect is the first collaboration hub that lets you focus on scaling your teams, not processes.",
    image: "https://reintersect.com/ogImage.png",
    imageAlt: "Reintersect",
  }}
/>

<main class="h-full w-full">
  {#if page.status === 404}
    <div class="flex h-full flex-col items-center justify-center">
      <h1 class="mb-2 text-4xl font-bold">Oops!</h1>
      <p class="text-lg">The page you're looking for doesn't exist.</p>
      <Button href="/" variant="link">Go back to the homepage</Button>
    </div>
  {:else}
    <div class="flex h-full flex-col items-center justify-center">
      <h1 class="text-4xl font-bold">Oops!</h1>
      <p class="text-lg">Something went wrong.</p>
    </div>
  {/if}
</main>
