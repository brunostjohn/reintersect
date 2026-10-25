<script module lang="ts">
  import { CALL_SUMMARY_REINTERSECT_OWNER } from "@reintersect/calls";
  import { RECAP_SUMMARY_FIXTURES } from "@reintersect/recap-svelte/fixtures";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallSummary from "./CallSummary.svelte";
  import { CALL_SUMMARY_FIXTURE } from "./callFixtures";

  const handles = new Map([
    ["m1", "Ada Lovelace"],
    ["m2", "Sam Okafor"],
    ["g1", "Priya Shah"],
  ]);
  const onCite = () => undefined;
  const headlineOnly = { ...CALL_SUMMARY_FIXTURE, nextSteps: [], topics: [] };
  const everyOwner = {
    ...CALL_SUMMARY_FIXTURE,
    nextSteps: [
      {
        owner: "m1",
        text: "Add retry telemetry to the importer.",
        due: "2026-09-28",
        cites: ["s33"],
      },
      { owner: "g1", text: "Send the partner brief.", due: "2026-09-29", cites: ["s35"] },
      {
        owner: CALL_SUMMARY_REINTERSECT_OWNER,
        text: "Draft the pricing sheet.",
        due: null,
        cites: ["s38"],
      },
      { owner: null, text: "Draft the support note.", due: null, cites: ["s40"] },
    ],
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Call summary",
    component: CallSummary,
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Full" args={{ summary: CALL_SUMMARY_FIXTURE, handles, onCite }} />

<Story
  name="Details open"
  args={{ summary: CALL_SUMMARY_FIXTURE, handles, onCite, detailsOpen: true }}
/>

<Story
  name="Owners, details open"
  args={{ summary: everyOwner, handles, onCite, detailsOpen: true }}
/>

<Story name="Without citations" args={{ summary: CALL_SUMMARY_FIXTURE, handles }} />

<Story name="Headline only" args={{ summary: headlineOnly, handles }} />

<Story name="Decide" args={{ summary: RECAP_SUMMARY_FIXTURES.decide, handles, onCite }} />

<Story
  name="Explore, details open"
  args={{ summary: RECAP_SUMMARY_FIXTURES.explore, handles, onCite, detailsOpen: true }}
/>

<Story
  name="Review, details open"
  args={{ summary: RECAP_SUMMARY_FIXTURES.review, handles, onCite, detailsOpen: true }}
/>

<Story
  name="Sync, details open"
  args={{ summary: RECAP_SUMMARY_FIXTURES.sync, handles, onCite, detailsOpen: true }}
/>

<Story
  name="Learn, details open"
  args={{ summary: RECAP_SUMMARY_FIXTURES.learn, handles, onCite, detailsOpen: true }}
/>

<Story
  name="Pitched, details open"
  args={{ summary: RECAP_SUMMARY_FIXTURES.pitched, handles, onCite, detailsOpen: true }}
/>

<Story
  name="Assess, details open"
  args={{ summary: RECAP_SUMMARY_FIXTURES.assess, handles, onCite, detailsOpen: true }}
/>

<Story name="Mixed purposes" args={{ summary: RECAP_SUMMARY_FIXTURES.mixed, handles, onCite }} />

<Story name="Notes only" args={{ summary: RECAP_SUMMARY_FIXTURES.notesOnly, handles, onCite }} />

<Story
  name="Phone, assess"
  globals={PHONE}
  args={{ summary: RECAP_SUMMARY_FIXTURES.assess, handles, onCite, detailsOpen: true }}
/>
