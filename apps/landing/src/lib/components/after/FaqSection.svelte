<script lang="ts">
  import CopySegments from "$lib/components/CopySegments.svelte";
  import { FAQ_COPY } from "$lib/copy/home";
  import "./after.css";
  import "./faq.css";
</script>

<section class="after-section faq" aria-labelledby="faq-title">
  <div class="after-inner">
    <h2 id="faq-title" class="after-heading">{FAQ_COPY.heading}</h2>
    <div class="faq-list">
      {#each FAQ_COPY.items as item (item.question)}
        <div class="faq-row">
          <h3 class="faq-question">{item.question}</h3>
          <p class="faq-answer"><CopySegments text={item.answer} surface="faq" /></p>
        </div>
      {/each}
    </div>
  </div>
</section>
