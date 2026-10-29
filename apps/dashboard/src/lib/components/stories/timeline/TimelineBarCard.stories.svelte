<script module lang="ts">
  import type { ViewStoryState } from "$lib/components/circleChat/board/viewStoryState";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { timelineStoryById } from "./storiesFixtures";
  import TimelineBarCard from "./TimelineBarCard.svelte";
  import TimelineHarness from "./TimelineHarness.svelte";

  interface CardStoryArgs {
    readonly storyId?: string;
    readonly theme?: StoryTheme;
    readonly sourcesState?: ViewStoryState;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Timeline bar card",
    render: template,
    args: { storyId: "story-mobile", theme: "dark" },
  });
</script>

{#snippet template(args: CardStoryArgs)}
  <TimelineHarness theme={args.theme} width="column" sourcesState={args.sourcesState}>
    <TimelineBarCard story={timelineStoryById(args.storyId ?? "story-mobile")} />
  </TimelineHarness>
{/snippet}

<Story name="Doing, where it stands" exportName="Doing" />

<Story name="Waiting on someone" exportName="WaitingOn" args={{ storyId: "story-pricing" }} />

<Story name="Person title" exportName="PersonTitle" args={{ storyId: "story-sso" }} />

<Story
  name="No where it stands yet"
  exportName="NoWhereStands"
  args={{ storyId: "story-hiring" }}
/>

<Story name="No sources you can see" exportName="NoSources" args={{ storyId: "story-evals" }} />

<Story name="More than 50 sources" exportName="ManySources" args={{ storyId: "story-launch" }} />

<Story name="Count still loading" exportName="CountLoading" args={{ sourcesState: "loading" }} />

<Story name="Count failed" exportName="CountFailed" args={{ sourcesState: "error" }} />

<Story name="Untitled" exportName="Untitled" args={{ storyId: "story-untitled" }} />

<Story name="Light" exportName="Light" args={{ theme: "light", storyId: "story-pricing" }} />
