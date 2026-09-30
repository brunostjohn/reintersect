<script lang="ts">
  import type { IntegrationProviderValue } from "@reintersect/backend/schema";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { ConnectionsSkeleton } from "$lib/components/ui/settings/parts/connections";
  import {
    describeLinks,
    IntegrationDirectoryRow,
  } from "$lib/components/ui/settings/parts/integrations";
  import {
    providerParam,
    WORKSPACE_INTEGRATIONS,
  } from "$lib/components/ui/settings/parts/organisation/integrations/definitions";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { useMemoryExtrasFeature, useOrgPermissions } from "$lib/hooks";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";

  const WORKSPACE_HREF = "/settings/workspace/integrations";
  const PAGE_DESCRIPTION = m.settings_circle_integrations_description();
  const LIST_CLASS = "overflow-hidden rounded-xl border border-muted-foreground/20";
  const LINK_CLASS =
    "inline-flex h-8 items-center rounded-md text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const extras = useMemoryExtrasFeature();
  const orgPermissions = useOrgPermissions();
  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: slug }));

  const teamId = $derived(
    (!circleQuery.stale && circleQuery.current?.slug === slug
      ? circleQuery.current.id
      : undefined) ?? "",
  );
  const integrationsQuery = useZeroQuery(() => queries.integrations.workspaceIntegrations({}));
  const linksQuery = useZeroQuery(() =>
    teamId === "" ? undefined : queries.integrations.circleLinks({ teamId }),
  );

  const isWorkspaceAdmin = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const loading = $derived(
    integrationsQuery.stale || linksQuery.stale || integrationsQuery.loading || linksQuery.loading,
  );
  const integrations = $derived(integrationsQuery.current ?? []);
  const circleLinks = $derived(linksQuery.current ?? []);
  const listed = $derived(
    WORKSPACE_INTEGRATIONS.filter((definition) => extras.current || definition.auth === "oauth"),
  );
  const emptyLine = $derived(
    extras.current
      ? m.settings_circle_integrations_empty_with_granola()
      : m.settings_circle_integrations_empty(),
  );

  const detailFor = (provider: IntegrationProviderValue, lostAccess: boolean) => {
    if (lostAccess) return m.settings_circle_integration_lost_access();
    if (linksQuery.error !== undefined) return m.settings_circle_integrations_links_load_failed();

    return describeLinks(
      provider,
      circleLinks.filter((link) => link.provider === provider),
    );
  };

  const rows = $derived(
    listed.map((definition) => {
      const row = integrations.find((item) => item.provider === definition.provider);
      const connected = row !== undefined && row.status === "Active";
      const lostAccess = connected && row.refreshFailedAt !== null;

      return {
        definition,
        connected,
        href: `/settings/circle/${slug}/integrations/${providerParam(definition.provider)}`,
        detail: connected
          ? detailFor(definition.provider, lostAccess)
          : m.settings_circle_integration_not_connected(),
      };
    }),
  );
  const connectedCount = $derived(rows.filter((row) => row.connected).length);
</script>

{#snippet workspaceLink()}
  <a
    href={WORKSPACE_HREF}
    onclick={(event) => navigateWithinSettings(event, WORKSPACE_HREF)}
    class={LINK_CLASS}
  >
    {m.settings_circle_integrations_workspace_link()}
  </a>
{/snippet}

<CircleSettingsPage {slug} title={m.common_labels_integrations()} description={PAGE_DESCRIPTION}>
  {#if loading}
    <div class={LIST_CLASS}>
      <ConnectionsSkeleton rows={listed.length} />
    </div>
  {:else if connectedCount === 0}
    <div class="{LIST_CLASS} px-4 py-4">
      <p class="text-[13px] text-muted-foreground" role="status">{emptyLine}</p>
      {#if isWorkspaceAdmin}
        <div class="mt-1">{@render workspaceLink()}</div>
      {/if}
    </div>
  {:else}
    <div class="{LIST_CLASS} divide-y divide-muted-foreground/20">
      {#each rows as row (row.definition.provider)}
        <IntegrationDirectoryRow
          icon={row.definition.icon}
          title={row.definition.title}
          detail={row.detail}
          href={row.connected ? row.href : undefined}
          onclick={(event) => navigateWithinSettings(event, row.href)}
          muted={!row.connected}
          action={row.connected || !isWorkspaceAdmin ? undefined : workspaceLink}
        />
      {/each}
    </div>
  {/if}
</CircleSettingsPage>
