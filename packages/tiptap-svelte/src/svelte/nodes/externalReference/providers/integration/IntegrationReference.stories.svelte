<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import IntegrationChipsStoryHarness from "./IntegrationChipsStoryHarness.svelte";
  import IntegrationStoryHarness from "./IntegrationStoryHarness.svelte";
  import {
    INTEGRATION_STORY_DEPLOYMENT,
    INTEGRATION_STORY_LONG,
    INTEGRATION_STORY_RUNBOOK,
    integrationStoryWithheld,
  } from "./integrationStoryFixtures";

  const { Story } = defineMeta({
    title: "Tiptap/References/Integration",
    component: IntegrationStoryHarness,
  });

  const LIGHT = { darkMode: { current: "light" } };
  const DARK = { darkMode: { current: "dark" } };

  const NOT_FOUND = integrationStoryWithheld("notFound");
  const FORBIDDEN = integrationStoryWithheld("forbidden");
  const UNAUTHORIZED = integrationStoryWithheld("unauthorized");
  const WITH_BLOCK = {
    ...INTEGRATION_STORY_DEPLOYMENT,
    block: { type: "uiBlock" as const, attrs: { catalog: 1, summary: "Deployed" }, content: [] },
  };
</script>

<Story name="Loading" args={{ mode: "loading", details: INTEGRATION_STORY_DEPLOYMENT }} />
<Story name="Fetching" args={{ mode: "fetching", details: INTEGRATION_STORY_DEPLOYMENT }} />
<Story name="With status" args={{ mode: "ready", details: INTEGRATION_STORY_DEPLOYMENT }} />
<Story
  name="With status, light"
  args={{ mode: "ready", details: INTEGRATION_STORY_DEPLOYMENT }}
  parameters={LIGHT}
/>
<Story
  name="With status, dark"
  args={{ mode: "ready", details: INTEGRATION_STORY_DEPLOYMENT }}
  parameters={DARK}
/>
<Story name="Without status" args={{ mode: "ready", details: INTEGRATION_STORY_RUNBOOK }} />
<Story name="Long title" args={{ mode: "ready", details: INTEGRATION_STORY_LONG }} />
<Story
  name="Unknown app"
  args={{ mode: "ready", details: INTEGRATION_STORY_DEPLOYMENT, app: null }}
/>
<Story name="Custom card pending block UI" args={{ mode: "ready", details: WITH_BLOCK }} />
<Story name="Not found" args={{ mode: "ready", details: NOT_FOUND }} />
<Story name="Restricted" args={{ mode: "ready", details: FORBIDDEN, title: "Q3 access review" }} />
<Story name="Not connected, admin" args={{ mode: "ready", details: UNAUTHORIZED }} />
<Story name="Not connected, member" args={{ mode: "ready", details: UNAUTHORIZED, admin: false }} />
<Story
  name="Not connected, dark"
  args={{ mode: "ready", details: UNAUTHORIZED }}
  parameters={DARK}
/>

<Story name="Chips in a paragraph" asChild>
  <IntegrationChipsStoryHarness />
</Story>

<Story name="Chips in a paragraph, light" parameters={LIGHT} asChild>
  <IntegrationChipsStoryHarness />
</Story>
