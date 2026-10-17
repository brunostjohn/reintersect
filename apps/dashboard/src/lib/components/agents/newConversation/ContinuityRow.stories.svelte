<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ContinuityRowPlayground from "./ContinuityRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/New conversation/Continuity row",
    component: ContinuityRowPlayground,
    parameters: { layout: "centered" },
  });
</script>

<Story name="Waiting for approval" args={{ state: "awaitingApproval" }} />

<Story
  name="Waiting for approval, light mode"
  args={{ state: "awaitingApproval" }}
  parameters={{ darkMode: { current: "light" } }}
/>

<Story name="Not waiting, running" args={{ state: "running" }} />

<Story name="Failed" args={{ state: "failed" }} />

<Story name="Recent" args={{ state: "recent" }} />
