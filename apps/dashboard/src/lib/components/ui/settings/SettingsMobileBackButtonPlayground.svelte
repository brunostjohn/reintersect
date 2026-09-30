<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    provideStoryZero,
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
  } from "$lib/components/zero/storyZero";

  type StoryState = "loading" | "error" | "empty" | "populated";

  interface Props {
    children: Snippet;
    state: StoryState;
  }

  const { children, state }: Props = $props();

  const circle = {
    id: "circle-story",
    slug: "design-systems",
    name: "Design systems",
    emoji: "🧭",
  };

  provideStoryZero(() => {
    if (state === "loading") return { current: undefined, details: STORY_UNKNOWN };
    if (state === "error") return { current: undefined, details: STORY_ERRORED };
    if (state === "empty") return { current: undefined, details: STORY_COMPLETE };

    return { current: circle, details: STORY_COMPLETE };
  });
</script>

<main class="min-h-screen bg-background p-8 text-foreground">
  {@render children()}
</main>
