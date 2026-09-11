<script lang="ts">
  import { onMount } from "svelte";
  import { createTestimonialReveal } from "./reveal";
  import TestimonialAttribution from "./TestimonialAttribution.svelte";
  import TestimonialPortrait from "./TestimonialPortrait.svelte";
  import TestimonialQuote from "./TestimonialQuote.svelte";
  import "./testimonial.css";

  interface Props {
    suspended: boolean;
  }

  const { suspended }: Props = $props();

  let section = $state<HTMLElement>();
  let portrait = $state<HTMLElement>();
  let payoff = $state<HTMLElement>();

  onMount(() => {
    if (!(section && portrait && payoff)) return;

    const reveal = createTestimonialReveal({ section, portrait, payoff });
    return () => reveal.destroy();
  });
</script>

<section id="testimonial" class="proof" data-reveal="armed" bind:this={section}>
  <figure class="proof-figure" aria-label="Konstantin Wohlwend’s experience with Reintersect">
    <TestimonialPortrait {suspended} bind:frame={portrait} />
    <TestimonialQuote bind:payoff />
    <figcaption class="proof-caption">
      <TestimonialAttribution />
    </figcaption>
  </figure>
</section>
