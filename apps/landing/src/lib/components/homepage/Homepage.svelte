<script lang="ts">
  import type { FeatureSelection } from "./feature-types";
  import type { ChapterCoordinator } from "./types";
  import { onMount } from "svelte";
  import Testimonial from "$lib/components/homepage/testimonial/Testimonial.svelte";
  import Waitlist from "$lib/components/Waitlist.svelte";
  import ChapterDemo from "./ChapterDemo.svelte";
  import { createChapterCoordinator } from "./chapter-coordinator";
  import { CHAPTERS } from "./chapters";
  import DitherField from "./DitherField.svelte";
  import FeatureBento from "./FeatureBento.svelte";
  import FeaturePanel from "./FeaturePanel.svelte";
  import HeroPreview from "./HeroPreview.svelte";
  import HomeConclusion from "./HomeConclusion.svelte";
  import HomeFooter from "./HomeFooter.svelte";
  import HomeHeader from "./HomeHeader.svelte";
  import "./surface.css";
  import "./navigation.css";
  import "./conclusion.css";
  import "./homepage.css";
  import "./chapters.css";

  let coordinator = $state<ChapterCoordinator>();
  let selection = $state<FeatureSelection | null>(null);

  $effect(() => {
    coordinator?.setSuspended(selection !== null);
  });

  onMount(() => {
    const instance = createChapterCoordinator();
    coordinator = instance;
    return () => instance.destroy();
  });
</script>

<div class="homepage-surface">
  <a class="homepage-skip" href="#early-access">Skip to early access</a>
  <HomeHeader earlyAccessHref="#early-access" />
  <main>
    <section class="homepage-opening" aria-labelledby="homepage-title">
      <div class="homepage-introduction">
        <h1 id="homepage-title">Get back<br>to building.</h1>
        <div class="homepage-invitation" id="early-access">
          <p>
            Reintersect is where teams building ambitious things turn conversations into decisions,
            and decisions into work done by agents. Without standups, handoffs, and endless context
            dumping in prompts.
          </p>
          <Waitlist inputId="homepage-hero-email" surface="hero" />
        </div>
      </div>
      <div class="homepage-preview-stage">
        <DitherField
          preset="hero"
          class="homepage-hero-field"
          avoid=".homepage-introduction"
          suspended={selection !== null}
        />
        <figure class="homepage-preview">
          <HeroPreview />
          <figcaption class="sr-only">
            A conversation, its Decision, and the completed agent work stay together in Reintersect.
          </figcaption>
        </figure>
      </div>
    </section>
    <div class="homepage-chapters">
      {#each CHAPTERS as chapter (chapter.id)}
        <section
          id={chapter.id}
          class={`homepage-chapter chapter-${chapter.id}`}
          aria-labelledby={`${chapter.id}-title`}
        >
          <div class="chapter-copy">
            <div class="chapter-heading">
              <h2 id={`${chapter.id}-title`}>{chapter.title}</h2>
              <p class="chapter-introduction">{chapter.introduction}</p>
            </div>
          </div>
          <ChapterDemo {chapter} {coordinator} suspended={selection !== null} />
          <div class="chapter-features">
            <FeatureBento
              section={chapter.id}
              suspended={selection !== null}
              onSelect={(value) => { selection = value; }}
            />
          </div>
        </section>
        {#if chapter.id === "decide"}
          <Testimonial suspended={selection !== null} />
        {/if}
      {/each}
    </div>
    <HomeConclusion
      featuresSuspended={selection !== null}
      onSelectFeature={(value) => { selection = value; }}
    />
  </main>
  <HomeFooter suspended={selection !== null} />
</div>

{#if selection}
  <FeaturePanel {selection} onClose={() => { selection = null; }} />
{/if}
