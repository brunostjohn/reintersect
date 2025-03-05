<script>
  import {
    Hero,
    Features,
    Content,
    Numbers,
    BigAssTestimonial,
    RubItIn,
    Testimonials,
    CTA,
    OneMoreContent,
  } from "$lib/components/hero";

  import { MetaTags } from "svelte-meta-tags";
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

<main>
  <Hero />
  <Numbers />
  <Content />
  <BigAssTestimonial />
  <OneMoreContent />
  <!-- <Features /> -->
  <!-- <RubItIn /> -->
  <!-- <Testimonials /> -->
  <CTA />
</main>
