<script lang="ts">
  import { dropIn } from "$lib/components/compare/pile/drop-in";
  import LogoMark from "$lib/components/Logo.svelte";
  import SlackGlyph from "$lib/components/replica/base/SlackGlyph.svelte";
  import { COMPARE_CONTRAST, COMPARE_COPY, COMPARE_THREAD } from "$lib/copy/compare";
  import CompareFlow from "./CompareFlow.svelte";
  import ComparePile from "./ComparePile.svelte";
  import CompareThread from "./CompareThread.svelte";
  import "./compare-pile.css";

  const { slack, reintersect } = COMPARE_CONTRAST;
</script>

<section id="side-by-side" class="compare-block" aria-labelledby="compare-contrast-title">
  <h2 id="compare-contrast-title">
    {#each COMPARE_COPY.contrastHeadingLines as line (line)}
      <span class="compare-heading-line">{line}</span>
    {/each}
  </h2>

  <div {@attach dropIn} class="compare-sides">
    <figure class="compare-side">
      <figcaption>
        <p class="compare-side-label"><SlackGlyph class="size-4" />{slack.label}</p>
        <h3>{slack.title}</h3>
        <p class="compare-side-note">{slack.note}</p>
        <p class="sr-only">{slack.narration}</p>
      </figcaption>
      <div class="compare-side-stage" aria-hidden="true" inert data-nosnippet>
        <CompareThread messages={COMPARE_THREAD}>
          {#snippet header()}
            <span class="text-sm font-semibold"># {slack.channel.slice(1)}</span>
          {/snippet}
        </CompareThread>
        <ComparePile />
      </div>
    </figure>

    <figure class="compare-side">
      <figcaption>
        <p class="compare-side-label">
          <span class="inline-flex" aria-hidden="true"><LogoMark class="size-4" /></span>
          {reintersect.label}
        </p>
        <h3>{reintersect.title}</h3>
        <p class="compare-side-note">{reintersect.note}</p>
        <p class="sr-only">{reintersect.narration}</p>
      </figcaption>
      <div
        class="compare-side-stage compare-side-stage-flow"
        aria-hidden="true"
        inert
        data-nosnippet
      >
        <CompareThread
          messages={COMPARE_THREAD}
          conversation={reintersect.conversation}
          agreed={reintersect.agreed}
        >
          {#snippet header()}
            <span class="text-sm font-semibold">💜 {reintersect.circle}</span>
          {/snippet}
          <CompareFlow />
        </CompareThread>
        <div class="compare-flow-event compare-side-rest" style:--i={8}>
          <p>{reintersect.rest}</p>
        </div>
      </div>
    </figure>
  </div>
</section>
