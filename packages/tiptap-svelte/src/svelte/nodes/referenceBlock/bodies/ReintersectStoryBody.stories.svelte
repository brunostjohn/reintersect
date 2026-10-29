<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    REINTERSECT_ADA,
    REINTERSECT_DANA,
    REINTERSECT_PERSON,
    REINTERSECT_SAM,
    REINTERSECT_STORY,
    REINTERSECT_STORY_ARCHIVED,
    REINTERSECT_STORY_DETAILS,
    REINTERSECT_STORY_DISMISSED,
    REINTERSECT_STORY_LONG,
    REINTERSECT_STORY_MERGED,
    REINTERSECT_STORY_MOVED_TO,
    REINTERSECT_STORY_WAITING,
    REINTERSECT_STORY_WAITING_MIXED,
    REINTERSECT_STORY_WAITING_ON_YOU,
    REINTERSECT_STORY_WAITING_OUTSIDE,
    REINTERSECT_STORY_WAITING_PROBABLE,
  } from "#svelte/nodes/externalReference/reintersectTargetFixtures.ts";
  import ReferenceBlockStoryHarness from "#svelte/nodes/referenceBlock/ReferenceBlockStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/References/Story Block",
    component: ReferenceBlockStoryHarness,
  });

  const people = [REINTERSECT_PERSON, REINTERSECT_ADA];
</script>

<Story
  name="Populated"
  args={{ mode: "ready", details: REINTERSECT_STORY_DETAILS, reintersect: { story: REINTERSECT_STORY } }}
/>
<Story
  name="Waiting on someone"
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: { story: REINTERSECT_STORY_WAITING, people },
  }}
/>
<Story
  name="Waiting on outside people"
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: {
      story: REINTERSECT_STORY_WAITING_OUTSIDE,
      waitingPeople: [REINTERSECT_DANA, REINTERSECT_SAM],
    },
  }}
/>
<Story
  name="Probably waiting on an outside person"
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: { story: REINTERSECT_STORY_WAITING_PROBABLE, waitingPeople: [REINTERSECT_SAM] },
  }}
/>
<Story
  name="Waiting on someone and an outside person"
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: {
      story: REINTERSECT_STORY_WAITING_MIXED,
      people,
      waitingPeople: [REINTERSECT_DANA],
    },
  }}
/>
<Story
  name="Outside people not readable"
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: { story: REINTERSECT_STORY_WAITING_OUTSIDE },
  }}
/>
<Story
  name="Waiting on you"
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: { story: REINTERSECT_STORY_WAITING_ON_YOU },
  }}
/>
<Story
  name="Long title and where it stands"
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: { story: REINTERSECT_STORY_LONG },
  }}
/>
<Story
  name="No where it stands yet"
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: { story: { ...REINTERSECT_STORY, emoji: null, whereStands: null } },
  }}
/>
<Story
  name="Dismissed"
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: { story: REINTERSECT_STORY_DISMISSED },
  }}
/>
<Story
  name="Archived"
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: { story: REINTERSECT_STORY_ARCHIVED },
  }}
/>
<Story
  name="Merged into another story"
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: { stories: [REINTERSECT_STORY_MERGED, REINTERSECT_STORY_MOVED_TO] },
  }}
/>
<Story
  name="Merged into a story you can't open"
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: { stories: [REINTERSECT_STORY_MERGED] },
  }}
/>
<Story name="Restricted" args={{ mode: "ready", details: REINTERSECT_STORY_DETAILS }} />
<Story name="Gone" args={{ mode: "removed", details: REINTERSECT_STORY_DETAILS }} />
<Story name="Loading" args={{ mode: "loading", details: REINTERSECT_STORY_DETAILS }} />
<Story
  name="Light"
  parameters={{ darkMode: { current: "light" } }}
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: { story: REINTERSECT_STORY_WAITING, people },
  }}
/>
<Story
  name="Light dismissed"
  parameters={{ darkMode: { current: "light" } }}
  args={{
    mode: "ready",
    details: REINTERSECT_STORY_DETAILS,
    reintersect: { story: REINTERSECT_STORY_DISMISSED },
  }}
/>
