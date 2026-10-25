<script lang="ts">
  import type { SceneCoordinator } from "$lib/components/scenes/types";
  import { onMount } from "svelte";
  import BentoSection from "$lib/components/after/BentoSection.svelte";
  import CloseSection from "$lib/components/after/CloseSection.svelte";
  import FaqSection from "$lib/components/after/FaqSection.svelte";
  import PileSection from "$lib/components/homepage/pile/PileSection.svelte";
  import Testimonial from "$lib/components/homepage/testimonial/Testimonial.svelte";
  import SkipLink from "$lib/components/SkipLink.svelte";
  import AgentSection from "$lib/components/scenes/agent/AgentSection.svelte";
  import CallsSection from "$lib/components/scenes/calls/CallsSection.svelte";
  import DecisionSection from "$lib/components/scenes/decision/DecisionSection.svelte";
  import { createSceneCoordinator } from "$lib/components/scenes/engine/coordinator";
  import HeroSection from "$lib/components/scenes/hero/HeroSection.svelte";
  import KnowsSection from "$lib/components/scenes/knows/KnowsSection.svelte";
  import RemembersSection from "$lib/components/scenes/remembers/RemembersSection.svelte";
  import WaitingSection from "$lib/components/scenes/waiting/WaitingSection.svelte";
  import HomeFooter from "./HomeFooter.svelte";
  import HomeHeader from "./HomeHeader.svelte";
  import { lockSmallViewport } from "./small-viewport";
  import "./surface.css";
  import "./homepage.css";

  let coordinator = $state<SceneCoordinator>();

  onMount(() => {
    const unlockSmallViewport = lockSmallViewport();
    const instance = createSceneCoordinator();
    coordinator = instance;
    return () => {
      instance.destroy();
      unlockSmallViewport();
    };
  });
</script>

<div class="homepage-surface">
  <SkipLink />
  <HomeHeader surface="nav" />
  <main id="main" class="homepage-main">
    <HeroSection {coordinator} />
    <PileSection />
    <KnowsSection {coordinator} />
    <WaitingSection {coordinator} />
    <DecisionSection {coordinator} />
    <AgentSection {coordinator} />
    <RemembersSection {coordinator} />
    <CallsSection {coordinator} />
    <Testimonial suspended={false} />
    <BentoSection />
    <FaqSection />
    <CloseSection />
  </main>
  <HomeFooter suspended={false} />
</div>
