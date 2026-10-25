<script lang="ts">
  import CompareFlow from "$lib/components/compare/CompareFlow.svelte";
  import ComparePile from "$lib/components/compare/ComparePile.svelte";
  import CompareThread from "$lib/components/compare/CompareThread.svelte";
  import DitherField from "$lib/components/homepage/DitherField.svelte";
  import LogoMark from "$lib/components/Logo.svelte";
  import LogoWithText from "$lib/components/LogoWithText.svelte";
  import SlackGlyph from "$lib/components/replica/base/SlackGlyph.svelte";
  import { COMPARE_CONTRAST, COMPARE_THREAD } from "$lib/copy/compare";
  import "$lib/components/compare/compare-pile.css";
  import "./og-card.css";
  import "./og-compare.css";

  const { slack, reintersect } = COMPARE_CONTRAST;
</script>

<section class="og-card og-compare">
  <div class="og-brand"><LogoWithText /></div>

  <div class="og-compare-side og-compare-slack">
    <p class="og-compare-label"><SlackGlyph class="size-5" />{slack.label}</p>
    <div class="og-compare-stage" inert aria-hidden="true">
      <div class="og-compare-scale compare-side-stage">
        <CompareThread messages={COMPARE_THREAD}>
          {#snippet header()}
            <span class="text-sm font-semibold"># {slack.channel.slice(1)}</span>
          {/snippet}
        </CompareThread>
        <ComparePile />
      </div>
    </div>
  </div>

  <div class="og-compare-side og-compare-reintersect">
    <p class="og-compare-label"><LogoMark class="size-5" />{reintersect.label}</p>
    <div class="og-compare-stage" inert aria-hidden="true">
      <DitherField preset="hero" class="og-compare-light" standin />
      <div class="og-compare-scale compare-side-stage compare-side-stage-flow">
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
      </div>
    </div>
  </div>
</section>
