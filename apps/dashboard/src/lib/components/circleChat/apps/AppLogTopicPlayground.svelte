<script module lang="ts">
  export type AppLogTopicStoryState = "moved" | "unmoved" | "focused" | "loading";
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { untrack } from "svelte";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { provideStoryZero, STORY_COMPLETE, STORY_UNKNOWN } from "$lib/components/zero/storyZero";
  import { postCountsFixture } from "$lib/story/turnStateFixtures";
  import AppLogTopic from "./AppLogTopic.svelte";

  interface Props {
    state?: AppLogTopicStoryState;
    theme?: StoryTheme;
  }

  const { state: topicState = "unmoved", theme }: Props = $props();

  const TEAM = { id: "team-product", slug: "product" };
  const THREAD = { id: "post-ci-main", title: "CI on main" };
  const CONVERSATION_TITLE = "Flaky deploys on main";

  provideStoryZero(() => {
    if (topicState === "loading") return { current: undefined, details: STORY_UNKNOWN };

    return {
      current: {
        id: THREAD.id,
        ...postCountsFixture({ id: THREAD.id, commentCount: 6, appEventCount: 7 }),
      },
      details: STORY_COMPLETE,
    };
  });

  const interaction = provideChatInteraction({
    teamId: () => TEAM.id,
    teamSlug: () => TEAM.slug,
  });

  if (untrack(() => topicState) === "focused") interaction.focus([THREAD.id], "tag");

  const moved = $derived(topicState === "moved");
  const focused = $derived(interaction.isFocused(THREAD.id));
</script>

<PrimitiveStoryFrame {theme} width="narrow" class="px-4">
  <div class="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
    <span class="shrink-0 tabular-nums">9:41 AM</span>
    <span class="shrink-0" aria-hidden="true">·</span>
    <AppLogTopic
      teamId={TEAM.id}
      threadId={THREAD.id}
      title={moved ? CONVERSATION_TITLE : THREAD.title}
      {moved}
      shown
      {focused}
      href={`#${THREAD.id}`}
      onopen={(click) => click.preventDefault()}
    />
  </div>
</PrimitiveStoryFrame>
