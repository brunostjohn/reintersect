<script lang="ts">
  import { COMPARE_COPY, COMPARE_FACTS } from "$lib/copy/compare";
  import CompareRefs from "./CompareRefs.svelte";
</script>

<section id="why" class="compare-block" aria-labelledby="compare-facts-title">
  <h2 id="compare-facts-title">{COMPARE_COPY.factsHeading}</h2>
  <div class="compare-facts">
    {#each COMPARE_FACTS as fact (fact.id)}
      <div class="compare-fact">
        <h3>{fact.title}</h3>
        <p>{fact.body}<CompareRefs ids={fact.sources} /></p>
      </div>
    {/each}
  </div>
</section>
