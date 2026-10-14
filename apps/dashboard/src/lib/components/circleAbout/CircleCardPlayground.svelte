<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type {
    CircleAboutStoryBanner,
    CircleAboutStoryRole,
    CircleAboutStoryState,
  } from "./circleAboutStoryFixtures";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import CircleAboutStoryProvider from "./CircleAboutStoryProvider.svelte";
  import CircleHoverCard from "./CircleHoverCard.svelte";
  import CircleMentionCard from "./CircleMentionCard.svelte";
  import { STORY_ABOUT_SLUG } from "./circleAboutStoryFixtures";
  import { CIRCLE_CARD_SURFACE_CLASS, CIRCLE_NAME_LINK_CLASS } from "./circleCard";

  interface Props {
    theme?: StoryTheme;
    state?: CircleAboutStoryState;
    role?: CircleAboutStoryRole;
    visibility?: "public" | "private";
    banner?: CircleAboutStoryBanner;
    longDescription?: boolean;
    crowd?: boolean;
    mode?: "card" | "trigger";
  }

  const {
    theme,
    state = "populated",
    role = "member",
    visibility = "public",
    banner = "ok",
    longDescription = false,
    crowd = false,
    mode = "card",
  }: Props = $props();
</script>

<PrimitiveStoryFrame {theme} width="column">
  <CircleAboutStoryProvider {state} {role} {visibility} {banner} {longDescription} {crowd}>
    {#if mode === "card"}
      <div class={CIRCLE_CARD_SURFACE_CLASS} data-circle-card-story={state}>
        <CircleMentionCard slug={STORY_ABOUT_SLUG} />
      </div>
    {:else}
      <!-- i18n-ignore: story sample sentence -->
      <p class="text-sm leading-6 text-foreground" data-circle-card-story="trigger">
        Ava moved the pricing review to
        <CircleHoverCard slug={STORY_ABOUT_SLUG} class="font-medium {CIRCLE_NAME_LINK_CLASS}">
          🚀 Launch
        </CircleHoverCard>
        so it ships with the rest of the October work.
      </p>
    {/if}
  </CircleAboutStoryProvider>
</PrimitiveStoryFrame>
