<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleIntegrationPage from "./CircleIntegrationPage.svelte";
  import CircleIntegrationsPlayground from "./CircleIntegrationsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle integration page",
    parameters: { layout: "fullscreen" },
  });

  const LOST_ACCESS_AT = Date.UTC(2026, 8, 20, 11, 30, 0);

  const REPOSITORIES = [
    { id: 12, fullName: "reintersect/dashboard", defaultBranch: "dev", private: true },
    { id: 18, fullName: "reintersect/backend", defaultBranch: "dev", private: true },
    { id: 24, fullName: "reintersect/agent-plugins", defaultBranch: "main", private: false },
    { id: 31, fullName: "reintersect/marketing", defaultBranch: "main", private: true },
  ];

  const TEAMS = [
    { id: "linear-team-1", key: "PLT", name: "Platform", color: "#5E6AD2", icon: "Rocket" },
    { id: "linear-team-2", key: "DES", name: "Design systems", color: "#BB87FC", icon: "palette" },
    { id: "linear-team-3", key: "GRW", name: "Growth", color: "#27AE60", icon: null },
  ];

  const FOLDERS = [
    { id: "folder-1", name: "Weekly planning", parentFolderId: null },
    { id: "folder-2", name: "Design reviews", parentFolderId: null },
    { id: "folder-3", name: "Customer calls", parentFolderId: null },
  ];

  const GITHUB_CONNECTED = [{ provider: "Github" as const }];
  const LINEAR_CONNECTED = [{ provider: "Linear" as const }];
  const GRANOLA_CONNECTED = [{ provider: "Granola" as const }];
  const GITHUB_LOST_ACCESS = [{ provider: "Github" as const, refreshFailedAt: LOST_ACCESS_AT }];

  const GITHUB_CIRCLE_LINKS = [
    { provider: "Github" as const, externalId: "12", externalName: "reintersect/dashboard" },
  ];
  const GITHUB_WORKSPACE_LINKS = [
    { provider: "Github" as const, externalId: "18", externalName: "reintersect/backend" },
  ];
  const GRANOLA_CIRCLE_LINKS = [
    { provider: "Granola" as const, externalId: "folder-2", externalName: "Design reviews" },
  ];
  const GRANOLA_WORKSPACE_LINKS = [
    { provider: "Granola" as const, externalId: "folder-1", externalName: "Weekly planning" },
  ];
</script>

<Story name="GitHub">
  <CircleIntegrationsPlayground
    integrations={GITHUB_CONNECTED}
    circleLinks={GITHUB_CIRCLE_LINKS}
    workspaceLinks={GITHUB_WORKSPACE_LINKS}
    repositories={REPOSITORIES}
    paid
  >
    <CircleIntegrationPage slug="design-systems" provider="Github" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="GitHub on the free plan">
  <CircleIntegrationsPlayground
    integrations={GITHUB_CONNECTED}
    circleLinks={GITHUB_CIRCLE_LINKS}
    workspaceLinks={GITHUB_WORKSPACE_LINKS}
    repositories={REPOSITORIES}
  >
    <CircleIntegrationPage slug="design-systems" provider="Github" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="GitHub with no repositories">
  <CircleIntegrationsPlayground integrations={GITHUB_CONNECTED}>
    <CircleIntegrationPage slug="design-systems" provider="Github" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="GitHub lost access">
  <CircleIntegrationsPlayground
    integrations={GITHUB_LOST_ACCESS}
    circleLinks={GITHUB_CIRCLE_LINKS}
    repositories={REPOSITORIES}
  >
    <CircleIntegrationPage slug="design-systems" provider="Github" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Linear loading">
  <CircleIntegrationsPlayground integrations={LINEAR_CONNECTED} circleLinks="loading" teams={TEAMS}>
    <CircleIntegrationPage slug="design-systems" provider="Linear" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Linear failed to load">
  <CircleIntegrationsPlayground integrations={LINEAR_CONNECTED} circleLinks="error" teams={TEAMS}>
    <CircleIntegrationPage slug="design-systems" provider="Linear" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Granola">
  <CircleIntegrationsPlayground
    integrations={GRANOLA_CONNECTED}
    circleLinks={GRANOLA_CIRCLE_LINKS}
    workspaceLinks={GRANOLA_WORKSPACE_LINKS}
    folders={FOLDERS}
    paid
  >
    <CircleIntegrationPage slug="design-systems" provider="Granola" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Not connected to the workspace">
  <CircleIntegrationsPlayground>
    <CircleIntegrationPage slug="design-systems" provider="Linear" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Not connected, not an admin">
  <CircleIntegrationsPlayground admin={false}>
    <CircleIntegrationPage slug="design-systems" provider="Granola" />
  </CircleIntegrationsPlayground>
</Story>

<Story name="Granola in a connected circle">
  <CircleIntegrationsPlayground
    integrations={GRANOLA_CONNECTED}
    circleLinks={GRANOLA_CIRCLE_LINKS}
    workspaceLinks={GRANOLA_WORKSPACE_LINKS}
    folders={FOLDERS}
    connectedTo="Rocicorp"
    paid
  >
    <CircleIntegrationPage slug="design-systems" provider="Granola" />
  </CircleIntegrationsPlayground>
</Story>
