<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    REINTERSECT_PERSON,
    REINTERSECT_PERSON_DETAILS,
    REINTERSECT_PERSON_LONG,
    REINTERSECT_PERSON_NO_SUBTITLE,
  } from "#svelte/nodes/externalReference/reintersectTargetFixtures.ts";
  import ReferenceBlockStoryHarness from "#svelte/nodes/referenceBlock/ReferenceBlockStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/References/Person Block",
    component: ReferenceBlockStoryHarness,
  });

  const PORTRAIT =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' fill='%23a1a1aa'/%3E%3Ccircle cx='20' cy='16' r='7' fill='%23f4f4f5'/%3E%3Cpath d='M6 40c2-9 8-13 14-13s12 4 14 13z' fill='%23f4f4f5'/%3E%3C/svg%3E";
</script>

<Story
  name="Populated"
  args={{
    mode: "ready",
    details: REINTERSECT_PERSON_DETAILS,
    reintersect: { people: [REINTERSECT_PERSON] },
  }}
/>
<Story
  name="With a photo"
  args={{
    mode: "ready",
    details: REINTERSECT_PERSON_DETAILS,
    reintersect: { people: [{ ...REINTERSECT_PERSON, imageUrl: PORTRAIT }] },
  }}
/>
<Story
  name="No subtitle"
  args={{
    mode: "ready",
    details: REINTERSECT_PERSON_DETAILS,
    reintersect: { people: [REINTERSECT_PERSON_NO_SUBTITLE] },
  }}
/>
<Story
  name="Long name and subtitle"
  args={{
    mode: "ready",
    details: REINTERSECT_PERSON_DETAILS,
    reintersect: { people: [REINTERSECT_PERSON_LONG] },
  }}
/>
<Story name="Restricted" args={{ mode: "ready", details: REINTERSECT_PERSON_DETAILS }} />
<Story name="Gone" args={{ mode: "removed", details: REINTERSECT_PERSON_DETAILS }} />
<Story
  name="Light"
  parameters={{ darkMode: { current: "light" } }}
  args={{
    mode: "ready",
    details: REINTERSECT_PERSON_DETAILS,
    reintersect: { people: [REINTERSECT_PERSON] },
  }}
/>
