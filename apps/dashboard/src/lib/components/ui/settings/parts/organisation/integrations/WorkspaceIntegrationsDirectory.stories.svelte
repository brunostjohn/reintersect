<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import type { WorkspaceIntegrationCircleLinkRow, WorkspaceIntegrationQueryRow } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    STORY_APP_INSTALL,
    STORY_APP_INSTALL_PAUSED,
    STORY_APP_INSTALL_RETIRED,
    STORY_APP_INSTALL_REVIEW,
    STORY_CONNECTOR,
    STORY_CONNECTOR_NEW,
    STORY_CONNECTOR_OFF,
  } from "./integrationStoryFixtures";
  import WorkspaceIntegrationsDirectory from "./WorkspaceIntegrationsDirectory.svelte";
  import WorkspaceIntegrationsPlayground from "./WorkspaceIntegrationsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations",
    parameters: { layout: "fullscreen" },
  });

  type World = Omit<ComponentProps<typeof WorkspaceIntegrationsPlayground>, "children">;

  const ORGANIZATION_ID = "organization-story";
  const CONNECTED_AT = Date.UTC(2026, 8, 12, 9, 0, 0);
  const LOST_AT = Date.UTC(2026, 8, 20, 9, 0, 0);

  const ROW = {
    id: "workspace-integration-github",
    organizationId: ORGANIZATION_ID,
    provider: "Github",
    installedByMemberId: null,
    status: "Active",
    composioConnectedAccountId: null,
    accountLabel: "reintersect",
    accountExternalId: null,
    tokenExpiresAt: null,
    refreshFailedAt: null,
    createdAt: CONNECTED_AT,
    updatedAt: CONNECTED_AT,
    metadata: null,
    installedByMember: undefined,
  } satisfies WorkspaceIntegrationQueryRow;

  const GITHUB_ROW = ROW;

  const LINEAR_ROW = {
    ...ROW,
    id: "workspace-integration-linear",
    provider: "Linear",
    accountLabel: "Acme",
  } satisfies WorkspaceIntegrationQueryRow;

  const LINEAR_LOST_ROW = {
    ...LINEAR_ROW,
    refreshFailedAt: LOST_AT,
  } satisfies WorkspaceIntegrationQueryRow;

  const TEAM = {
    id: "team-engineering",
    createdAt: CONNECTED_AT,
    name: "Engineering",
    emoji: "⚙️",
    slug: "engineering",
    description: null,
    image: null,
    imageTransformedAt: null,
    visibility: "public",
    joinPolicy: "open",
    external: false,
    agentLevel: null,
    legacyPostCount: 12,
    legacyEventCount: 3,
    orgId: ORGANIZATION_ID,
    legacyLatestActivityId: null,
    kind: "chat",
    legacyLatestStreamEntryId: null,
  } as const;

  const DESIGN_TEAM = { ...TEAM, id: "team-design", name: "Design", emoji: "🎨", slug: "design" };

  const CIRCLE_LINK = {
    id: "circle-link-core",
    organizationId: ORGANIZATION_ID,
    provider: "Github",
    externalId: "1",
    externalName: "reintersect/dashboard",
    commentBack: true,
    historyDays: 90,
    teamId: TEAM.id,
    createdAt: CONNECTED_AT,
    updatedAt: CONNECTED_AT,
    team: TEAM,
  } satisfies WorkspaceIntegrationCircleLinkRow;

  const CIRCLE_LINKS = [
    CIRCLE_LINK,
    { ...CIRCLE_LINK, id: "circle-link-design", teamId: DESIGN_TEAM.id, team: DESIGN_TEAM },
    {
      ...CIRCLE_LINK,
      id: "circle-link-linear",
      provider: "Linear",
      externalId: "team-core",
      externalName: "Core platform",
    },
  ] satisfies WorkspaceIntegrationCircleLinkRow[];
</script>

{#snippet directory(world: World, platform = false)}
  <WorkspaceIntegrationsPlayground {...world}>
    <WorkspaceIntegrationsDirectory {platform} />
  </WorkspaceIntegrationsPlayground>
{/snippet}

<Story name="Loading">{@render directory({ loading: true })}</Story>

<Story name="Nothing connected">{@render directory({})}</Story>

<Story name="Connected, used by circles">
  {@render directory({ integrations: [GITHUB_ROW, LINEAR_ROW], circleLinks: CIRCLE_LINKS })}
</Story>

<Story name="Access lost">
  {@render directory({ integrations: [GITHUB_ROW, LINEAR_LOST_ROW], circleLinks: CIRCLE_LINKS })}
</Story>

<Story name="With apps and MCP servers">
  {@render directory(
    {
      integrations: [GITHUB_ROW, LINEAR_ROW],
      circleLinks: CIRCLE_LINKS,
      appInstalls: [
        STORY_APP_INSTALL_REVIEW,
        STORY_APP_INSTALL_RETIRED,
        STORY_APP_INSTALL_PAUSED,
      ],
      mcpConnectors: [STORY_CONNECTOR, STORY_CONNECTOR_NEW, STORY_CONNECTOR_OFF],
    },
    true,
  )}
</Story>

<Story name="Apps and MCP servers loading">
  {@render directory(
    {
      integrations: [GITHUB_ROW],
      queryStates: { "appInstalls.workspace": "loading", "mcpConnectors.workspace": "loading" },
    },
    true,
  )}
</Story>

<Story name="No apps or MCP servers yet">
  {@render directory({ integrations: [GITHUB_ROW] }, true)}
</Story>

<Story name="Apps and MCP servers failed to load">
  {@render directory(
    {
      integrations: [GITHUB_ROW],
      queryStates: { "appInstalls.workspace": "error", "mcpConnectors.workspace": "error" },
    },
    true,
  )}
</Story>

<Story name="Apps and MCP servers, one each">
  {@render directory(
    {
      integrations: [GITHUB_ROW, LINEAR_ROW],
      appInstalls: [STORY_APP_INSTALL],
      mcpConnectors: [STORY_CONNECTOR],
    },
    true,
  )}
</Story>
