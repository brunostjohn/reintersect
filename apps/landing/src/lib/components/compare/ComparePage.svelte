<script lang="ts">
  import CloseSection from "$lib/components/after/CloseSection.svelte";
  import Backers from "$lib/components/cta/Backers.svelte";
  import PrimaryCta from "$lib/components/cta/PrimaryCta.svelte";
  import TalkCta from "$lib/components/cta/TalkCta.svelte";
  import HomeFooter from "$lib/components/homepage/HomeFooter.svelte";
  import HomeHeader from "$lib/components/homepage/HomeHeader.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import LogoMark from "$lib/components/Logo.svelte";
  import SlackGlyph from "$lib/components/replica/base/SlackGlyph.svelte";
  import SkipLink from "$lib/components/SkipLink.svelte";
  import { COMPARE_ADDONS, COMPARE_CONTRAST, COMPARE_COPY, COMPARE_ROWS } from "$lib/copy/compare";
  import CompareContrast from "./CompareContrast.svelte";
  import CompareFacts from "./CompareFacts.svelte";
  import CompareProof from "./CompareProof.svelte";
  import CompareSources from "./CompareSources.svelte";
  import CompareSwitch from "./CompareSwitch.svelte";
  import CompareTable from "./CompareTable.svelte";
  import "$lib/components/homepage/surface.css";
  import "./compare.css";
  import "./compare-blocks.css";

  const titleId = "compare-title";
  const [goodAt, stillOnYou, withReintersect] = COMPARE_COPY.addonsColumns;
</script>

{#snippet slackLabel()}
  <SlackGlyph class="size-4" />{COMPARE_CONTRAST.slack.label}
{/snippet}

{#snippet reintersectLabel()}
  <LogoMark class="size-4" />{COMPARE_CONTRAST.reintersect.label}
{/snippet}

{#snippet goodAtLabel()}
  <Icon id="circle-check" size={16} class="compare-mark-good" />{goodAt}
{/snippet}

{#snippet stillOnYouLabel()}
  <Icon id="circle-alert" size={16} class="compare-mark-left" />{stillOnYou}
{/snippet}

{#snippet withReintersectLabel()}
  <LogoMark class="size-4" />{withReintersect}
{/snippet}

<div class="homepage-surface">
  <SkipLink />
  <HomeHeader surface="nav" />
  <main id="main" class="compare-main" aria-labelledby={titleId}>
    <div class="compare-page">
      <div class="compare-hero">
        <h1 id={titleId}>
          {#each COMPARE_COPY.headingLines as line (line)}
            <span class="compare-heading-line">{line}</span>
          {/each}
        </h1>
        <p class="compare-intro">{COMPARE_COPY.intro}</p>
        <div class="compare-actions">
          <PrimaryCta surface="compare" label={COMPARE_COPY.primaryCta} />
          <TalkCta surface="compare" variant="button" label={COMPARE_COPY.secondaryCta} />
        </div>
        <div class="compare-notes">
          <Backers />
        </div>
      </div>

      <CompareContrast />
      <CompareFacts />

      <section id="who-does-what" class="compare-block" aria-labelledby="compare-table-title">
        <h2 id="compare-table-title">{COMPARE_COPY.tableHeading}</h2>
        <CompareTable
          labelledBy="compare-table-title"
          columns={COMPARE_COPY.tableColumns}
          rows={COMPARE_ROWS}
          fold={{
            after: 4,
            showAll: COMPARE_COPY.tableShowAll(COMPARE_ROWS.length),
            showLess: COMPARE_COPY.tableShowLess,
          }}
          columnLabels={[slackLabel, reintersectLabel]}
        />
      </section>

      <section id="add-ons" class="compare-block" aria-labelledby="compare-addons-title">
        <h2 id="compare-addons-title">{COMPARE_COPY.addonsHeading}</h2>
        <p class="compare-block-line">{COMPARE_COPY.addonsLine}</p>
        <CompareTable
          labelledBy="compare-addons-title"
          columns={COMPARE_COPY.addonsColumns}
          rows={COMPARE_ADDONS}
          fold={{
            after: 3,
            showAll: COMPARE_COPY.tableShowAll(COMPARE_ADDONS.length),
            showLess: COMPARE_COPY.tableShowLess,
          }}
          columnLabels={[goodAtLabel, stillOnYouLabel, withReintersectLabel]}
        />
      </section>

      <CompareProof />
      <CompareSwitch />
      <CompareSources />
    </div>

    <CloseSection surface="compare" />
  </main>
  <HomeFooter suspended={false} />
</div>
