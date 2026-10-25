<script lang="ts">
  import { citationsFor } from "./sources";

  interface Props {
    ids: readonly string[];
  }

  const { ids }: Props = $props();

  const citations = $derived(citationsFor(ids));
</script>

{#if citations.length > 0}
  <sup class="compare-refs"
    >{#each citations as citation (citation.id)}
      <span class="compare-ref-item"
        ><a href={`#${citation.anchor}`} class="compare-ref" aria-describedby={citation.anchor}
          >{citation.number}</a
        ></span
      >
    {/each}</sup
  >
{/if}
