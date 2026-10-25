<script lang="ts">
  import TestimonialAttribution from "$lib/components/homepage/testimonial/TestimonialAttribution.svelte";
  import TestimonialPortrait from "$lib/components/homepage/testimonial/TestimonialPortrait.svelte";
  import { TESTIMONIAL_COPY } from "$lib/copy/home";
  import "$lib/components/homepage/testimonial/testimonial.css";
</script>

<figure class="compare-block compare-proof" aria-label={TESTIMONIAL_COPY.label}>
  <TestimonialPortrait suspended={false} />
  <blockquote class="compare-proof-quote">
    <p>“{TESTIMONIAL_COPY.lead} <strong>{TESTIMONIAL_COPY.payoff}</strong>”</p>
  </blockquote>
  <figcaption class="compare-proof-caption">
    <TestimonialAttribution />
  </figcaption>
</figure>
