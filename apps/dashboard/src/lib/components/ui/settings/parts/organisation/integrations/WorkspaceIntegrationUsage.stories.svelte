<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import type { WorkspaceIntegrationCircleLinkRow } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { IntegrationSection } from "$lib/components/ui/settings/parts/integrations";
  import WorkspaceIntegrationUsage from "./WorkspaceIntegrationUsage.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integration usage",
    parameters: { layout: "fullscreen" },
  });

  type UsageProps = ComponentProps<typeof WorkspaceIntegrationUsage>;

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px]";

  const ORGANIZATION_ID = "organization-story";
  const LINKED_AT = Date.UTC(2026, 8, 12, 9, 0, 0);

  const TEAM = {
    id: "team-engineering",
    createdAt: LINKED_AT,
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
  const SUPPORT_TEAM = {
    ...TEAM,
    id: "team-support",
    name: "Support",
    emoji: "🛟",
    slug: "support",
  };

  const LINK = {
    id: "circle-link-dashboard",
    organizationId: ORGANIZATION_ID,
    provider: "Github",
    externalId: "1",
    externalName: "reintersect/dashboard",
    commentBack: true,
    historyDays: 90,
    teamId: TEAM.id,
    createdAt: LINKED_AT,
    updatedAt: LINKED_AT,
    team: TEAM,
  } satisfies WorkspaceIntegrationCircleLinkRow;

  const LINKS = [
    LINK,
    { ...LINK, id: "circle-link-backend", externalId: "2", externalName: "reintersect/backend" },
    {
      ...LINK,
      id: "circle-link-design",
      externalId: "3",
      externalName: "reintersect/sdk",
      teamId: DESIGN_TEAM.id,
      team: DESIGN_TEAM,
    },
    {
      ...LINK,
      id: "circle-link-support",
      externalId: "4",
      externalName: null,
      teamId: SUPPORT_TEAM.id,
      team: SUPPORT_TEAM,
    },
  ] satisfies WorkspaceIntegrationCircleLinkRow[];
</script>

{#snippet section(props: UsageProps)}
  <div class={FRAME}>
    <div class={COLUMN}>
      <IntegrationSection
        title="Where it's used"
        description="Circles that link GitHub from their own settings."
      >
        <WorkspaceIntegrationUsage {...props} />
      </IntegrationSection>
    </div>
  </div>
{/snippet}

<Story name="Loading">
  {@render section({ provider: "Github", name: "GitHub", links: [], loading: true })}
</Story>

<Story name="No circle links it">
  {@render section({ provider: "Github", name: "GitHub", links: [], loading: false })}
</Story>

<Story name="Linked from three circles">
  {@render section({ provider: "Github", name: "GitHub", links: LINKS, loading: false })}
</Story>
