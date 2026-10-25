<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { COMPARE_COPY, COMPARE_SOURCES } from "$lib/copy/compare";
  import { sourceAnchor } from "./sources";
</script>

<section id="sources" class="compare-section" aria-labelledby="compare-sources-heading">
  <h2 id="compare-sources-heading">{COMPARE_COPY.sourcesHeading}</h2>
  <ol class="compare-sources">
    {#each COMPARE_SOURCES as source (source.id)}
      <li id={sourceAnchor(source.id)} class="compare-source">
        <a href={source.href} class="compare-source-link" rel="noreferrer">
          {source.label}
          <Icon id="arrow-up-right" size={14} aria-hidden="true" />
        </a>
        {#if source.quote}
          <q class="compare-source-quote">{source.quote}</q>
        {/if}
      </li>
    {/each}
  </ol>
</section>
