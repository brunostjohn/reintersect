<script module lang="ts">
  export type AppLogTopicTagStoryState = "loaded" | "loading" | "missing" | "failed";
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import {
    provideStoryZero,
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
  } from "$lib/components/zero/storyZero";
  import { postCountsFixture } from "$lib/story/turnStateFixtures";
  import AppLogTopicTag from "./AppLogTopicTag.svelte";

  interface Props {
    state?: AppLogTopicTagStoryState;
    theme?: StoryTheme;
  }

  const { state: countState = "loaded", theme }: Props = $props();

  const THREAD = { id: "post-ci-main", title: "CI on main" };

  let focused = $state(false);

  provideStoryZero(() => {
    if (countState === "loading") return { current: undefined, details: STORY_UNKNOWN };
    if (countState === "missing") return { current: undefined, details: STORY_COMPLETE };
    if (countState === "failed") return { current: undefined, details: STORY_ERRORED };

    return {
      current: {
        id: THREAD.id,
        ...postCountsFixture({ id: THREAD.id, commentCount: 6, appEventCount: 7 }),
      },
      details: STORY_COMPLETE,
    };
  });
</script>

<PrimitiveStoryFrame {theme} width="narrow" class="px-4">
  <div class="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
    <span class="shrink-0 tabular-nums">9:41 AM</span>
    <span class="shrink-0" aria-hidden="true">·</span>
    <AppLogTopicTag
      teamId="team-product"
      threadId={THREAD.id}
      title={THREAD.title}
      {focused}
      onselect={() => (focused = !focused)}
      onpreview={() => undefined}
    />
  </div>
</PrimitiveStoryFrame>
