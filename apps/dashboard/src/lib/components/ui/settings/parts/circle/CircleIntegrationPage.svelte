<!-- biome-ignore-all lint/a11y/noHeaderScope: scope is a GranolaFolderList prop, not a table cell attribute -->
<script lang="ts">
  import type { IntegrationProviderValue } from "@reintersect/backend/schema";
  import type { ConnectorHistoryDays } from "@reintersect/effect/schema";
  import type { GranolaFolderTarget } from "$lib/components/ui/settings/parts/organisation/integrations/useGranolaConnect.svelte";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { clampImportWindow, GRANOLA_WORKSPACE_FOLDER_ID } from "@reintersect/effect/schema";
  import { mutators, queries } from "@reintersect/zero";
  import { createQuery } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { formatConnectionDate } from "$lib/components/connections";
  import {
    GranolaFolderList,
    IntegrationPageHeader,
    IntegrationSection,
  } from "$lib/components/ui/settings/parts/integrations";
  import {
    providerHref,
    workspaceIntegrationFor,
  } from "$lib/components/ui/settings/parts/organisation/integrations/definitions";
  import { integrationTone } from "$lib/components/ui/settings/parts/organisation/integrations/workspaceIntegrationStatus";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions, useWorkspacePlan } from "$lib/hooks";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";
  import ConnectorHistorySelect from "./ConnectorHistorySelect.svelte";
  import {
    githubRepositoriesQueryOptions,
    granolaFoldersQueryOptions,
    linearTeamsQueryOptions,
  } from "./connectorQueries";
  import {
    agreedHistoryDays,
    connectorImportKey,
    connectorLinkState,
    latestConnectorImports,
  } from "./connectorRows";
  import LinearTeamList from "./LinearTeamList.svelte";
  import RepositoryList from "./RepositoryList.svelte";

  const DEFAULT_HISTORY_DAYS: ConnectorHistoryDays = 90;
  const NO_CIRCLES: ReadonlySet<string> = new Set();
  const LINK_CLASS =
    "rounded-sm text-[13px] text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const SECTION_LINES = {
    Github: m.settings_circle_integration_github_section(),
    Linear: m.settings_circle_integration_linear_section(),
    Granola: m.settings_circle_integration_granola_section(),
  } satisfies Record<IntegrationProviderValue, string>;

  interface Props {
    slug: string;
    provider: IntegrationProviderValue;
  }

  const { slug, provider }: Props = $props();

  const auth = useAuthContext();
  const orgPermissions = useOrgPermissions();
  const plan = useWorkspacePlan();
  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: slug }));

  const circle = $derived(
    !circleQuery.stale && circleQuery.current?.slug === slug ? circleQuery.current : undefined,
  );
  const circleConnection = useCircleConnection(() => circle?.id);
  const counterpart = $derived(circleConnection.identity?.counterpart);
  const teamId = $derived(circle?.id ?? "");
  const integrationsQuery = useZeroQuery(() => queries.integrations.workspaceIntegrations({}));
  const linksQuery = useZeroQuery(() =>
    teamId === "" ? undefined : queries.integrations.circleLinks({ teamId }),
  );
  const workspaceLinksQuery = useZeroQuery(() => queries.integrations.workspaceLinks({}));
  const importsQuery = useZeroQuery(() =>
    teamId === "" ? undefined : queries.integrations.connectorImports({ teamId }),
  );

  let chosenHistoryDays = $state<ConnectorHistoryDays | null>(null);

  const paid = $derived(plan.paid);
  const definition = $derived(workspaceIntegrationFor(provider));
  const integration = $derived(
    (integrationsQuery.current ?? []).find((row) => row.provider === provider),
  );
  const tone = $derived(integrationTone(integration ?? null));
  const connected = $derived(tone !== "neutral");
  const isWorkspaceAdmin = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const workspacePage = $derived(providerHref(provider));

  const failedAt = $derived(integration?.refreshFailedAt ?? null);
  const failedOn = $derived(
    failedAt === null ? null : formatConnectionDate(new Date(failedAt).toISOString()),
  );
  const facts = $derived.by(() => {
    if (!connected) return m.settings_circle_integration_not_connected();
    if (tone === "failed") {
      return failedOn === null
        ? m.settings_circle_integration_lost_access()
        : m.settings_circle_integration_lost_access_on({ failedOn });
    }

    if (circle === undefined) return m.settings_circle_integration_in_this_circle();
    if (counterpart !== undefined) {
      return m.settings_circle_integration_in_connected_circle({ name: counterpart.displayName });
    }

    return m.settings_circle_integration_in_circle({ emoji: circle.emoji, name: circle.name });
  });

  const teamsQuery = createQuery(() =>
    linearTeamsQueryOptions({ orgId: auth.orgId, enabled: provider === "Linear" && connected }),
  );
  const repositoriesQuery = createQuery(() =>
    githubRepositoriesQueryOptions({
      orgId: auth.orgId,
      enabled: provider === "Github" && connected,
    }),
  );
  const foldersQuery = createQuery(() =>
    granolaFoldersQueryOptions({ orgId: auth.orgId, enabled: provider === "Granola" && connected }),
  );
  const teams = $derived(teamsQuery.data?.teams ?? []);
  const repositories = $derived(repositoriesQuery.data?.repositories ?? []);
  const folders = $derived(foldersQuery.data?.folders ?? []);

  const circleLinks = $derived(
    (linksQuery.current ?? []).filter((link) => link.provider === provider),
  );
  const workspaceLinks = $derived(
    (workspaceLinksQuery.current ?? []).filter((link) => link.provider === provider),
  );
  const linkedIds = $derived(new Set(circleLinks.map((link) => link.externalId)));
  const linkedCount = $derived(
    new Set([...circleLinks, ...workspaceLinks].map((link) => link.externalId)).size,
  );
  const countLabel = $derived(
    linkedCount === 0
      ? m.common_labels_none_linked()
      : m.common_counts_linked({ count: linkedCount }),
  );
  const everything = $derived(
    workspaceLinks.some((link) => link.externalId === GRANOLA_WORKSPACE_FOLDER_ID),
  );
  const circleOptions = $derived(
    Array.fromNullable(circle).map(({ id, name, emoji }) =>
      counterpart === undefined
        ? { id, name, emoji }
        : { id, name: counterpart.displayName, emoji: "" },
    ),
  );

  const linkedHistoryDays = $derived(agreedHistoryDays(circleLinks));
  const historyDays = $derived(
    clampImportWindow({
      days: linkedHistoryDays ?? chosenHistoryDays ?? DEFAULT_HISTORY_DAYS,
      paid,
    }),
  );

  const linksStatus = $derived.by(() => {
    if (linksQuery.error || workspaceLinksQuery.error) return "failed" as const;
    if (
      linksQuery.stale ||
      workspaceLinksQuery.stale ||
      !(linksQuery.complete && workspaceLinksQuery.complete)
    ) {
      return "loading" as const;
    }

    return "ready" as const;
  });

  const connectorStatus = (query: { isError: boolean; isPending: boolean }) => {
    if (linksStatus === "failed" || query.isError) return "failed" as const;
    if (linksStatus === "loading" || query.isPending) return "loading" as const;

    return "ready" as const;
  };

  const linkState = (externalId: string) =>
    connectorLinkState({ externalId, circleLinks, workspaceLinks });

  const imports = $derived(latestConnectorImports(importsQuery.current ?? []));

  const importFor = (externalId: string) => imports.get(connectorImportKey(provider, externalId));

  const folderChoice = (folderId: string) => ({
    everyone: workspaceLinks.some((link) => link.externalId === folderId),
    circleIds: linkedIds.has(folderId) ? new Set([teamId]) : NO_CIRCLES,
  });

  const linkToCircle = useZeroMutation(() => ({
    mutator: mutators.workspaceIntegrations.linkCircle,
    errorMessage: m.settings_circle_integration_link_failed(),
    key: (args: { externalId: string }) => args.externalId,
  }));
  const unlinkFromCircle = useZeroMutation(() => ({
    mutator: mutators.workspaceIntegrations.unlinkCircle,
    errorMessage: m.settings_circle_integration_unlink_failed(),
    key: (args: { externalId: string }) => args.externalId,
  }));
  const setCommentBack = useZeroMutation(() => ({
    mutator: mutators.workspaceIntegrations.setCommentBack,
    errorMessage: m.settings_circle_integration_comment_back_failed(),
    key: (args: { externalId: string }) => args.externalId,
  }));
  const setHistoryDays = useZeroMutation(() => ({
    mutator: mutators.workspaceIntegrations.setHistoryDays,
    errorMessage: m.settings_workspace_integrations_history_days_failed(),
  }));

  const isPending = (externalId: string) =>
    linkToCircle.isPendingFor(externalId) ||
    unlinkFromCircle.isPendingFor(externalId) ||
    setCommentBack.isPendingFor(externalId);

  const externalNameFor = (externalId: string) => {
    if (provider === "Github") {
      return (
        repositories.find((repository) => String(repository.id) === externalId)?.fullName ?? null
      );
    }
    if (provider === "Linear") return teams.find((team) => team.id === externalId)?.name ?? null;

    return folders.find((folder) => folder.id === externalId)?.name ?? null;
  };

  const toggleLink = (externalId: string, linked: boolean) => {
    if (teamId === "") return;

    if (!linked) {
      void unlinkFromCircle.mutate({ provider, teamId, externalId });
      return;
    }

    void linkToCircle.mutate({
      id: createId(),
      provider,
      teamId,
      externalId,
      externalName: externalNameFor(externalId),
      historyDays,
    });
  };

  const commentBack = (externalId: string, enabled: boolean) => {
    if (teamId === "") return;

    void setCommentBack.mutate({ provider, externalId, teamId, commentBack: enabled });
  };

  const chooseHistoryDays = (days: ConnectorHistoryDays) => {
    chosenHistoryDays = days;

    if (teamId === "") return;

    void setHistoryDays.mutate({ provider, externalId: null, teamId, historyDays: days });
  };
</script>

{#snippet workspaceLink(label: string)}
  <a
    href={workspacePage}
    onclick={(event) => navigateWithinSettings(event, workspacePage)}
    class={LINK_CLASS}
  >
    {label}
  </a>
{/snippet}

{#snippet reconnectLink()}
  {@render workspaceLink(m.settings_circle_integration_reconnect())}
{/snippet}

{#snippet heading()}
  <IntegrationPageHeader
    icon={definition.icon}
    title={definition.title}
    {facts}
    {tone}
    action={tone === "failed" && isWorkspaceAdmin ? reconnectLink : undefined}
  />
{/snippet}

{#snippet aside()}
  {#if linksStatus === "ready"}
    <p class="text-xs leading-tight tabular-nums text-muted-foreground">{countLabel}</p>
  {/if}
{/snippet}

<CircleSettingsPage
  {slug}
  title={definition.title}
  back={{ href: `/settings/circle/${slug}/integrations`, label: m.common_labels_integrations() }}
  {heading}
>
  {#if connected}
    <div class="space-y-4">
      <IntegrationSection title={m.common_labels_settings()}>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
          <div class="min-w-0 flex-1 basis-56">
            <p class="text-[13px] font-medium leading-tight">
              {m.common_labels_import_history()}
            </p>
            <p class="mt-px text-[11px] leading-snug text-muted-foreground">
              {m.settings_workspace_integrations_history_description()}
            </p>
          </div>
          <ConnectorHistorySelect value={historyDays} {paid} onchange={chooseHistoryDays} />
        </div>
      </IntegrationSection>

      <IntegrationSection
        title={m.settings_circle_integration_in_this_circle()}
        description={SECTION_LINES[provider]}
        {aside}
      >
        {#if provider === "Github"}
          <RepositoryList
            {repositories}
            linkedRepositoryIds={linkedIds}
            {isPending}
            status={connectorStatus(repositoriesQuery)}
            linkScope="circle"
            {linkState}
            {importFor}
            {historyDays}
            {paid}
            ontoggle={toggleLink}
            oncommentback={commentBack}
            onhistorydays={chooseHistoryDays}
            onretry={() => void repositoriesQuery.refetch()}
            chrome="bare"
          />
        {:else if provider === "Linear"}
          <LinearTeamList
            {teams}
            linkedTeamIds={linkedIds}
            {isPending}
            status={connectorStatus(teamsQuery)}
            linkScope="circle"
            {linkState}
            {importFor}
            {historyDays}
            {paid}
            ontoggle={toggleLink}
            oncommentback={commentBack}
            onhistorydays={chooseHistoryDays}
            onretry={() => void teamsQuery.refetch()}
            chrome="bare"
          />
        {:else}
          <GranolaFolderList
            {folders}
            status={connectorStatus(foldersQuery)}
            scope="circle"
            {everything}
            circles={circleOptions}
            circleId={teamId}
            choiceFor={folderChoice}
            isSaving={isPending}
            {importFor}
            {historyDays}
            {paid}
            onhistorydays={chooseHistoryDays}
            onChoose={({ folderId, chosen }: GranolaFolderTarget) => toggleLink(folderId, chosen)}
            onretry={() => void foldersQuery.refetch()}
            workspaceHref={workspacePage}
            chrome="bare"
          />
        {/if}
      </IntegrationSection>
    </div>
  {:else}
    <div class="rounded-xl border border-muted-foreground/20 px-4 py-4">
      <p class="text-[13px] text-muted-foreground" role="status">
        {m.settings_circle_integration_connect_first_prefix({ provider: definition.title })}
        {#if isWorkspaceAdmin}
          {@render workspaceLink(m.common_labels_workspace_settings())}
        {:else}
          {m.common_labels_workspace_settings()}
        {/if}
        {m.settings_circle_integration_connect_first_suffix()}
      </p>
    </div>
  {/if}
</CircleSettingsPage>
