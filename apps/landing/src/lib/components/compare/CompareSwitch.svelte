<script lang="ts">
  import BentoCard from "$lib/components/after/bento/BentoCard.svelte";
  import ConnectFragment from "$lib/components/after/bento/ConnectFragment.svelte";
  import ImportFragment from "$lib/components/after/bento/ImportFragment.svelte";
  import CopySegments from "$lib/components/CopySegments.svelte";
  import { COMPARE_COPY, COMPARE_SWITCH } from "$lib/copy/compare";
  import { BENTO_CONNECT_CARD, BENTO_SLACK_CARD } from "$lib/copy/home";
  import "$lib/components/after/bento.css";

  const LISTS = [
    { id: "switch", heading: COMPARE_COPY.switchIfHeading, items: COMPARE_SWITCH.switchIf },
    { id: "stay", heading: COMPARE_COPY.stayIfHeading, items: COMPARE_SWITCH.stayIf },
  ];
</script>

<section id="should-you-switch" class="compare-block" aria-labelledby="compare-switch-title">
  <h2 id="compare-switch-title">{COMPARE_COPY.switchHeading}</h2>
  <div class="compare-switch">
    {#each LISTS as list (list.id)}
      <div class="compare-switch-list">
        <h3>{list.heading}</h3>
        <ul>
          {#each list.items as item, index (index)}
            <li><CopySegments text={item} surface="compare" /></li>
          {/each}
        </ul>
      </div>
    {/each}
  </div>
  <div id="moving-over" class="compare-moving">
    <h3>{COMPARE_COPY.movingHeading}</h3>
    <div class="compare-moving-cards">
      <BentoCard title={BENTO_SLACK_CARD.title} body={BENTO_SLACK_CARD.body} surface="compare">
        <ImportFragment />
      </BentoCard>
      <BentoCard title={BENTO_CONNECT_CARD.title} body={BENTO_CONNECT_CARD.body} surface="compare">
        <ConnectFragment />
      </BentoCard>
    </div>
  </div>
</section>
