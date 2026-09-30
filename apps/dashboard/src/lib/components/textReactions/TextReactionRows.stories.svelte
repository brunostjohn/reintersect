<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import TextReactionRowsStoryHarness from "./TextReactionRowsStoryHarness.svelte";
  import {
    POPULATED_REACTIONS,
    REINTERSECT_REACTIONS,
    SHIP_ANCHOR,
    STORY_VIEWER,
    storyReaction,
  } from "./textReactionStoryFixtures.ts";

  const WITHOUT_MINE = Array.filter(
    POPULATED_REACTIONS,
    ({ createdByTeamMember }) => createdByTeamMember?.member?.user?.id !== STORY_VIEWER.userId,
  );

  const MANY_REACTORS = Array.map(
    ["alex", "priya", "mateo", "june", "noah", "sam"] as const,
    (person, index) =>
      storyReaction({ id: `many-${index}`, person, emoji: "🚀", anchor: SHIP_ANCHOR }),
  );

  const { Story } = defineMeta({
    title: "Dashboard/Reactions/Text reaction rows",
    component: TextReactionRowsStoryHarness,
    parameters: { layout: "centered" },
  });
</script>

<Story name="With my reaction" args={{ reactions: POPULATED_REACTIONS }} />

<Story name="Without my reaction" args={{ reactions: WITHOUT_MINE }} />

<Story name="Many reactors" args={{ reactions: MANY_REACTORS }} />

<Story name="With a Reintersect reaction" args={{ reactions: REINTERSECT_REACTIONS }} />

<Story name="Static rows" args={{ reactions: POPULATED_REACTIONS, live: false }} />

<Story
  name="Guest rows"
  args={{ reactions: POPULATED_REACTIONS, live: false, presentation: "guest" }}
/>

<Story
  name="Light mode"
  parameters={{ darkMode: { current: "light" } }}
  args={{ reactions: POPULATED_REACTIONS }}
/>
