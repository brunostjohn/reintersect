<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GranolaStoryHarness from "./GranolaStoryHarness.svelte";
  import { GRANOLA_STORY_SUMMARY } from "./referenceStoryFixtures";

  const { Story } = defineMeta({
    title: "Tiptap/Granola/Note Preview",
    component: GranolaStoryHarness,
  });

  const FOLLOW_UPS = `## Follow ups

- Draft the launch note
  - Ask legal about the transcript
  - Ask support about the rollout copy
- Book the readiness review
- Close the pilot feedback loop`;

  const LONG_SUMMARY = `${GRANOLA_STORY_SUMMARY}\n\n${FOLLOW_UPS}`;
</script>

<Story name="Loading" args={{ mode: "loading" }} />
<Story name="Fetching" args={{ mode: "fetching" }} />
<Story name="Ready" args={{ mode: "ready" }} />
<Story
  name="Calendar title matches the note"
  args={{ mode: "ready", note: { calendarTitle: "Weekly product sync" } }}
/>
<Story name="Ready with owner" args={{ mode: "ready", note: { ownerName: "Oat Benson" } }} />
<Story name="Long note" args={{ mode: "ready", note: { description: LONG_SUMMARY } }} />
<Story name="Plain note" args={{ mode: "ready", note: { description: "We agreed the order." } }} />
<Story name="No attendees" args={{ mode: "ready", note: { attendees: [] } }} />
<Story name="No folders" args={{ mode: "ready", note: { folderNames: [] } }} />
<Story
  name="No transcript"
  args={{ mode: "ready", note: { transcriptAvailable: false, folderNames: [] } }}
/>
<Story name="Placeholder" args={{ mode: "placeholder" }} />
<Story name="Removed" args={{ mode: "removed" }} />
<Story name="Rate limited" args={{ mode: "rateLimited" }} />
<Story name="Disconnected" args={{ mode: "disconnected" }} />
<Story name="Temporarily unavailable" args={{ mode: "unavailable" }} />
<Story name="Inaccessible" args={{ mode: "inaccessible" }} />
