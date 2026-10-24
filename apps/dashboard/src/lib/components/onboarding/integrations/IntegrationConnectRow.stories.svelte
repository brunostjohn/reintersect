<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import type {
    WorkspaceIntegrationCircleLinkRow,
    WorkspaceIntegrationQueryRow,
    WorkspaceIntegrationWorkspaceLinkRow,
  } from "$lib/components/ui/settings/parts/organisation/integrations/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import WorkspaceIntegrationsPlayground from "$lib/components/ui/settings/parts/organisation/integrations/WorkspaceIntegrationsPlayground.svelte";
  import GranolaConnectRow from "./GranolaConnectRow.svelte";
  import IntegrationConnectRow from "./IntegrationConnectRow.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Onboarding/Integration rows",
    parameters: { layout: "fullscreen" },
  });

  type World = Omit<ComponentProps<typeof WorkspaceIntegrationsPlayground>, "children">;

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const ORGANIZATION_ID = "organization-story";
  const CONNECTED_AT = Date.UTC(2026, 8, 27, 9, 0, 0);

  const GRANOLA_ROW = {
    id: "workspace-integration-granola",
    organizationId: ORGANIZATION_ID,
    provider: "Granola",
    installedByMemberId: null,
    status: "Active",
    composioConnectedAccountId: null,
    accountLabel: "Granola",
    accountExternalId: null,
    tokenExpiresAt: null,
    refreshFailedAt: null,
    createdAt: CONNECTED_AT,
    updatedAt: CONNECTED_AT,
    metadata: null,
    installedByMember: undefined,
  } satisfies WorkspaceIntegrationQueryRow;

  const GITHUB_ROW = {
    ...GRANOLA_ROW,
    id: "workspace-integration-github",
    provider: "Github",
    accountLabel: "acme-inc",
  } satisfies WorkspaceIntegrationQueryRow;

  const GENERAL = {
    id: "team-general",
    name: "General",
    emoji: "👋",
    slug: "general",
    description: null,
    image: null,
    imageTransformedAt: null,
    createdAt: CONNECTED_AT,
    visibility: "public",
    joinPolicy: "open",
    external: false,
    agentLevel: null,
    legacyPostCount: 4,
    legacyEventCount: 0,
    orgId: ORGANIZATION_ID,
    legacyLatestActivityId: null,
    kind: "chat",
    legacyLatestStreamEntryId: null,
  } as const;

  const DESIGN = { ...GENERAL, id: "team-design", name: "Design", emoji: "🎨", slug: "design" };

  const CIRCLES = [{ team: GENERAL }, { team: DESIGN }];

  const EVERYTHING_LINK = {
    id: "workspace-link-everything",
    organizationId: ORGANIZATION_ID,
    provider: "Granola",
    externalId: "workspace",
    externalName: "Everything",
    commentBack: false,
    historyDays: 30,
    createdAt: CONNECTED_AT,
    updatedAt: CONNECTED_AT,
  } satisfies WorkspaceIntegrationWorkspaceLinkRow;

  const DESIGN_REVIEWS_LINK = {
    id: "circle-link-design-reviews",
    organizationId: ORGANIZATION_ID,
    provider: "Granola",
    externalId: "fol_design_reviews",
    externalName: "Design reviews",
    commentBack: false,
    historyDays: 30,
    teamId: DESIGN.id,
    createdAt: CONNECTED_AT,
    updatedAt: CONNECTED_AT,
    team: DESIGN,
  } satisfies WorkspaceIntegrationCircleLinkRow;

  const CIRCLE_LINKS = [
    DESIGN_REVIEWS_LINK,
    {
      ...DESIGN_REVIEWS_LINK,
      id: "circle-link-customer-calls",
      externalId: "fol_customer_calls",
      externalName: "Customer calls",
      teamId: GENERAL.id,
      team: GENERAL,
    },
  ] satisfies WorkspaceIntegrationCircleLinkRow[];

  const FOLDERS = [
    { id: "fol_customer_calls", name: "Customer calls", parentFolderId: null },
    { id: "fol_design_reviews", name: "Design reviews", parentFolderId: null },
  ];
</script>

{#snippet rows(world: World)}
  <WorkspaceIntegrationsPlayground circles={CIRCLES} folders={FOLDERS} {...world}>
    <div class="mx-auto w-full max-w-xl px-4 py-10">
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        <IntegrationConnectRow provider="Github" />
        <div class="border-t border-border/70"></div>
        <IntegrationConnectRow provider="Linear" />
        <div class="border-t border-border/70"></div>
        <GranolaConnectRow />
      </div>
    </div>
  </WorkspaceIntegrationsPlayground>
{/snippet}

<Story name="Granola not connected">{@render rows({})}</Story>

<Story name="Granola connected, nothing linked">
  {@render rows({ integrations: [GITHUB_ROW, GRANOLA_ROW] })}
</Story>

<Story name="Granola sends everything to the workspace">
  {@render rows({ integrations: [GITHUB_ROW, GRANOLA_ROW], workspaceLinks: [EVERYTHING_LINK] })}
</Story>

<Story name="Granola folders linked to circles">
  {@render rows({ integrations: [GITHUB_ROW, GRANOLA_ROW], circleLinks: CIRCLE_LINKS })}
</Story>

<Story name="Granola linked on a phone" globals={phoneViewport}>
  {@render rows({ integrations: [GITHUB_ROW, GRANOLA_ROW], circleLinks: CIRCLE_LINKS })}
</Story>

<Story name="Loading">{@render rows({ loading: true })}</Story>
