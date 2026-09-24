<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleIntegrationsDirectory from "./CircleIntegrationsDirectory.svelte";
  import CircleIntegrationsPlayground from "./CircleIntegrationsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle integrations",
    parameters: { layout: "fullscreen" },
  });

  const LOST_ACCESS_AT = Date.UTC(2026, 8, 20, 11, 30, 0);

  const ALL_CONNECTED = [
    { provider: "Github" as const },
    { provider: "Linear" as const },
    { provider: "Granola" as const },
  ];

  const LOST_GITHUB = [
    { provider: "Github" as const, refreshFailedAt: LOST_ACCESS_AT },
    { provider: "Linear" as const },
    { provider: "Granola" as const },
  ];

  const CIRCLE_LINKS = [
    { provider: "Github" as const, externalId: "12", externalName: "reintersect/dashboard" },
    { provider: "Github" as const, externalId: "18", externalName: "reintersect/backend" },
    { provider: "Linear" as const, externalId: "linear-team-1", externalName: "Platform" },
    { provider: "Granola" as const, externalId: "workspace", externalName: "Everything" },
  ];
</script>

<Story name="Loading">
  <CircleIntegrationsPlayground integrations="loading" circleLinks="loading">
    <CircleIntegrationsDirectory slug="design-systems" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Nothing connected">
  <CircleIntegrationsPlayground>
    <CircleIntegrationsDirectory slug="design-systems" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Nothing connected, not an admin">
  <CircleIntegrationsPlayground admin={false}>
    <CircleIntegrationsDirectory slug="design-systems" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="All connected">
  <CircleIntegrationsPlayground integrations={ALL_CONNECTED} circleLinks={CIRCLE_LINKS}>
    <CircleIntegrationsDirectory slug="design-systems" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Only Linear connected">
  <CircleIntegrationsPlayground integrations={[{ provider: "Linear" }]} circleLinks={CIRCLE_LINKS}>
    <CircleIntegrationsDirectory slug="design-systems" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="GitHub lost access">
  <CircleIntegrationsPlayground integrations={LOST_GITHUB} circleLinks={CIRCLE_LINKS}>
    <CircleIntegrationsDirectory slug="design-systems" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Links failed to sync">
  <CircleIntegrationsPlayground integrations={ALL_CONNECTED} circleLinks="error">
    <CircleIntegrationsDirectory slug="design-systems" />
  </CircleIntegrationsPlayground>
</Story>
