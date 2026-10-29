<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    REINTERSECT_CIRCLE,
    REINTERSECT_CIRCLE_DETAILS,
    REINTERSECT_CIRCLE_EXTERNAL,
    REINTERSECT_CIRCLE_EXTERNAL_DETAILS,
    REINTERSECT_CIRCLE_LONG,
  } from "#svelte/nodes/externalReference/reintersectTargetFixtures.ts";
  import ReferenceBlockStoryHarness from "#svelte/nodes/referenceBlock/ReferenceBlockStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/References/Circle Block",
    component: ReferenceBlockStoryHarness,
  });
</script>

<Story
  name="Private circle"
  args={{
    mode: "ready",
    details: REINTERSECT_CIRCLE_DETAILS,
    reintersect: { circle: REINTERSECT_CIRCLE },
  }}
/>
<Story
  name="Public external circle"
  args={{
    mode: "ready",
    details: REINTERSECT_CIRCLE_EXTERNAL_DETAILS,
    reintersect: { circle: REINTERSECT_CIRCLE_EXTERNAL },
  }}
/>
<Story
  name="No description"
  args={{
    mode: "ready",
    details: REINTERSECT_CIRCLE_DETAILS,
    reintersect: { circle: { ...REINTERSECT_CIRCLE, description: null } },
  }}
/>
<Story
  name="Long name and description"
  args={{
    mode: "ready",
    details: REINTERSECT_CIRCLE_DETAILS,
    reintersect: { circle: REINTERSECT_CIRCLE_LONG },
  }}
/>
<Story name="Restricted" args={{ mode: "ready", details: REINTERSECT_CIRCLE_DETAILS }} />
<Story name="Gone" args={{ mode: "removed", details: REINTERSECT_CIRCLE_DETAILS }} />
<Story
  name="Light"
  parameters={{ darkMode: { current: "light" } }}
  args={{
    mode: "ready",
    details: REINTERSECT_CIRCLE_EXTERNAL_DETAILS,
    reintersect: { circle: REINTERSECT_CIRCLE_EXTERNAL },
  }}
/>
