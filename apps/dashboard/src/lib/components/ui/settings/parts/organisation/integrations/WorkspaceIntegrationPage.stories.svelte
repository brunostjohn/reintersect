<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import type { ConnectorImportRow } from "$lib/components/ui/settings/parts/circle/connectorRows";
  import type {
    WorkspaceIntegrationCircleLinkRow,
    WorkspaceIntegrationQueryRow,
    WorkspaceIntegrationWorkspaceLinkRow,
  } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import WorkspaceIntegrationPage from "./WorkspaceIntegrationPage.svelte";
  import WorkspaceIntegrationsPlayground from "./WorkspaceIntegrationsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integration page",
    parameters: { layout: "fullscreen" },
  });

  type World = Omit<ComponentProps<typeof WorkspaceIntegrationsPlayground>, "children">;

  const ORGANIZATION_ID = "organization-story";
  const CONNECTED_AT = Date.UTC(2026, 8, 12, 9, 0, 0);
  const LOST_AT = Date.UTC(2026, 8, 20, 9, 0, 0);
  const DAY_MS = 24 * 60 * 60 * 1000;

  const USER = {
    id: "user-bruno",
    name: "Bruno St John",
    email: "bruno@example.com",
    emailVerified: true,
    image: null,
    imageTransformedAt: null,
    createdAt: CONNECTED_AT,
    updatedAt: CONNECTED_AT,
    stripeCustomerId: null,
    role: null,
    banned: null,
    banReason: null,
    banExpires: null,
    twoFactorEnabled: null,
    normalizedEmail: null,
    firstName: "Bruno",
    lastName: "St John",
    productsUsed: [],
  };

  const MEMBER = {
    id: "member-bruno",
    organizationId: ORGANIZATION_ID,
    userId: USER.id,
    role: "owner",
    subtitle: null,
    teamId: null,
    slug: null,
    timeZone: null,
    deactivated: false,
    agentInitiationsEnabled: true,
    setupChecklistDismissedAt: null,
    setupChecklistCompletedAt: null,
    setupSkippedItems: [],
    presenceOverride: null,
    presenceOverrideUntil: null,
    customStatusEmoji: null,
    customStatusText: null,
    customStatusUntil: null,
    dndCallsRing: true,
    inCallSince: null,
    sortName: "bruno st john",
    createdAt: CONNECTED_AT,
    updatedAt: CONNECTED_AT,
    user: USER,
  };

  const GITHUB_ROW = {
    id: "workspace-integration-github",
    organizationId: ORGANIZATION_ID,
    provider: "Github",
    installedByMemberId: MEMBER.id,
    status: "Active",
    composioConnectedAccountId: null,
    accountLabel: "reintersect",
    accountExternalId: null,
    tokenExpiresAt: null,
    refreshFailedAt: null,
    createdAt: CONNECTED_AT,
    updatedAt: CONNECTED_AT,
    metadata: null,
    installedByMember: MEMBER,
  } satisfies WorkspaceIntegrationQueryRow;

  const GITHUB_LOST_ROW = {
    ...GITHUB_ROW,
    refreshFailedAt: LOST_AT,
  } satisfies WorkspaceIntegrationQueryRow;

  const LINEAR_ROW = {
    ...GITHUB_ROW,
    id: "workspace-integration-linear",
    provider: "Linear",
    accountLabel: "Acme",
  } satisfies WorkspaceIntegrationQueryRow;

  const GRANOLA_ROW = {
    ...GITHUB_ROW,
    id: "workspace-integration-granola",
    provider: "Granola",
    accountLabel: "Granola workspace",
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
    postCount: 12,
    eventCount: 3,
    orgId: ORGANIZATION_ID,
    latestActivityId: null,
    kind: "chat",
    latestStreamEntryId: null,
  } as const;

  const DESIGN_TEAM = { ...TEAM, id: "team-design", name: "Design", emoji: "🎨", slug: "design" };

  const CIRCLE_LINK = {
    id: "circle-link-dashboard",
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

  const GITHUB_CIRCLE_LINKS = [
    CIRCLE_LINK,
    {
      ...CIRCLE_LINK,
      id: "circle-link-backend",
      externalId: "2",
      externalName: "reintersect/backend",
    },
    {
      ...CIRCLE_LINK,
      id: "circle-link-design",
      externalId: "3",
      externalName: "reintersect/sdk",
      teamId: DESIGN_TEAM.id,
      team: DESIGN_TEAM,
    },
  ] satisfies WorkspaceIntegrationCircleLinkRow[];

  const LINEAR_CIRCLE_LINKS = [
    {
      ...CIRCLE_LINK,
      id: "circle-link-core",
      provider: "Linear",
      externalId: "team-core",
      externalName: "Core platform",
    },
  ] satisfies WorkspaceIntegrationCircleLinkRow[];

  const WORKSPACE_LINK = {
    id: "workspace-link-dashboard",
    organizationId: ORGANIZATION_ID,
    provider: "Github",
    externalId: "1",
    externalName: "reintersect/dashboard",
    commentBack: true,
    historyDays: 90,
    createdAt: CONNECTED_AT,
    updatedAt: CONNECTED_AT,
  } satisfies WorkspaceIntegrationWorkspaceLinkRow;

  const GITHUB_WORKSPACE_LINKS = [
    WORKSPACE_LINK,
    { ...WORKSPACE_LINK, id: "workspace-link-backend", externalId: "2" },
  ] satisfies WorkspaceIntegrationWorkspaceLinkRow[];

  const LINEAR_WORKSPACE_LINKS = [
    {
      ...WORKSPACE_LINK,
      id: "workspace-link-core",
      provider: "Linear",
      externalId: "team-core",
      externalName: "Core platform",
    },
  ] satisfies WorkspaceIntegrationWorkspaceLinkRow[];

  const GITHUB_DONE_IMPORT = {
    id: "import-repository-1",
    organizationId: ORGANIZATION_ID,
    provider: "Github",
    externalId: "1",
    teamId: null,
    sinceAt: CONNECTED_AT - 30 * DAY_MS,
    status: "done",
    imported: 46,
    total: null,
    runId: "run-repository-1",
    cursor: null,
    error: null,
    startedAt: CONNECTED_AT,
    finishedAt: CONNECTED_AT,
    createdAt: CONNECTED_AT,
    updatedAt: CONNECTED_AT,
  } satisfies ConnectorImportRow;

  const RUNNING_IMPORT = {
    id: "import-team-core",
    organizationId: ORGANIZATION_ID,
    provider: "Linear",
    externalId: "team-core",
    teamId: null,
    sinceAt: CONNECTED_AT - 90 * DAY_MS,
    status: "running",
    imported: 26,
    total: null,
    runId: "run-team-core",
    cursor: null,
    error: null,
    startedAt: CONNECTED_AT,
    finishedAt: null,
    createdAt: CONNECTED_AT,
    updatedAt: CONNECTED_AT,
  } satisfies ConnectorImportRow;

  const TEAMS = [
    { id: "team-core", key: "CORE", name: "Core platform", color: "#773aed", icon: null },
    { id: "team-growth", key: "GRW", name: "Growth", color: "#2dd4bf", icon: null },
    { id: "team-design", key: "DSG", name: "Design", color: null, icon: "palette" },
  ];

  const REPOSITORIES = [
    { id: 1, fullName: "reintersect/dashboard", defaultBranch: "main", private: true },
    { id: 2, fullName: "reintersect/backend", defaultBranch: "main", private: true },
    { id: 3, fullName: "reintersect/sdk", defaultBranch: "main", private: false },
  ];

  const FOLDERS = [
    { id: "fol_design_reviews", name: "Design reviews", parentFolderId: null },
    { id: "fol_customer_calls", name: "Customer calls", parentFolderId: null },
    { id: "fol_weekly_standups", name: "Weekly standups", parentFolderId: null },
  ] as const;

  const CIRCLES = [{ team: TEAM }, { team: DESIGN_TEAM }];
</script>

{#snippet providerPage(world: World, provider: "Github" | "Linear" | "Granola")}
  <WorkspaceIntegrationsPlayground {...world}>
    <WorkspaceIntegrationPage {provider} />
  </WorkspaceIntegrationsPlayground>
{/snippet}

<Story name="GitHub, connected">
  {@render providerPage(
    {
      integrations: [GITHUB_ROW],
      circleLinks: GITHUB_CIRCLE_LINKS,
      workspaceLinks: GITHUB_WORKSPACE_LINKS,
      imports: [GITHUB_DONE_IMPORT],
      repositories: REPOSITORIES,
      circles: CIRCLES,
      paid: true,
    },
    "Github",
  )}
</Story>

<Story name="Linear, importing history">
  {@render providerPage(
    {
      integrations: [LINEAR_ROW],
      circleLinks: LINEAR_CIRCLE_LINKS,
      workspaceLinks: LINEAR_WORKSPACE_LINKS,
      imports: [RUNNING_IMPORT],
      teams: TEAMS,
      circles: CIRCLES,
      paid: true,
    },
    "Linear",
  )}
</Story>

<Story name="Granola, connected">
  {@render providerPage(
    { integrations: [GRANOLA_ROW], circles: CIRCLES, folders: FOLDERS, paid: true },
    "Granola",
  )}
</Story>

<Story name="GitHub, free plan">
  {@render providerPage(
    {
      integrations: [GITHUB_ROW],
      circleLinks: GITHUB_CIRCLE_LINKS,
      workspaceLinks: GITHUB_WORKSPACE_LINKS,
      repositories: REPOSITORIES,
      circles: CIRCLES,
    },
    "Github",
  )}
</Story>

<Story name="GitHub, access lost">
  {@render providerPage(
    { integrations: [GITHUB_LOST_ROW], circleLinks: GITHUB_CIRCLE_LINKS, circles: CIRCLES },
    "Github",
  )}
</Story>

<Story name="GitHub, not connected"> {@render providerPage({ integrations: [] }, "Github")} </Story>

<Story name="Loading">{@render providerPage({ loading: true }, "Github")}</Story>
