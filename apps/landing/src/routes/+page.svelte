<script>
  import { MetaTags } from "svelte-meta-tags";
  import {
    Hero,
    Content,
    Numbers,
    BigAssTestimonial,
    CTA,
    OneMoreContent,
  } from "$lib/components/hero";
  import { LogoWithText } from "$lib/components";
</script>

<MetaTags
  title="Reintersect"
  description="Reintersect is a post-based workspace comms platform that replaces Slack’s noisy chat with focused, high-signal conversations."
  canonical="https://reintersect.com"
  openGraph={{
    url: "https://reintersect.com",
    title: "Reintersect",
    description:
      "Reintersect is a post-based workspace comms platform that replaces Slack’s noisy chat with focused, high-signal conversations.",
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
      "Reintersect is a post-based workspace comms platform that replaces Slack’s noisy chat with focused, high-signal conversations.",
    image: "https://reintersect.com/ogImage.png",
    imageAlt: "Reintersect",
  }}
/>

<main
  class="align-start flex h-full w-full flex-col justify-start bg-brand-500 p-6 text-left sm:p-8 md:p-12"
>
  <p
    class="mb-auto max-w-screen-lg text-5xl font-semibold text-white sm:text-6xl md:text-7xl lg:text-8xl"
  >
    Work is never going to be the same.
  </p>
  <LogoWithText class="max-h-24 w-fit max-w-64 sm:h-24 sm:max-w-fit" />
  <!-- <Hero /> -->
  <!-- <Numbers /> -->
  <!-- <Content /> -->
  <!-- <BigAssTestimonial /> -->
  <!-- <OneMoreContent /> -->
  <!-- <Features /> -->
  <!-- <RubItIn /> -->
  <!-- <Testimonials /> -->
  <!-- <CTA /> -->
</main>
