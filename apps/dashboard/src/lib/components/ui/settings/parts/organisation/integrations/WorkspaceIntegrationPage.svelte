<!-- biome-ignore-all lint/a11y/noHeaderScope: scope is a GranolaFolderList prop, not a table cell attribute -->
<script lang="ts">
  import type { IntegrationProviderValue } from "@reintersect/backend/schema";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { integrationProviderLabel } from "@reintersect/effect/schema";
  import { Button, Skeleton } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { createQuery } from "@tanstack/svelte-query";
  import { toast } from "svelte-sonner";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import ConnectorHistorySelect from "$lib/components/ui/settings/parts/circle/ConnectorHistorySelect.svelte";
  import {
    githubRepositoriesQueryOptions,
    granolaFoldersQueryOptions,
    linearTeamsQueryOptions,
  } from "$lib/components/ui/settings/parts/circle/connectorQueries";
  import LinearTeamList from "$lib/components/ui/settings/parts/circle/LinearTeamList.svelte";
  import RepositoryList from "$lib/components/ui/settings/parts/circle/RepositoryList.svelte";
  import {
    GranolaFolderList,
    IntegrationPageHeader,
    IntegrationSection,
  } from "$lib/components/ui/settings/parts/integrations";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { gotoWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useMemoryExtrasRedirect } from "$lib/hooks";
  import DisconnectWorkspaceIntegrationDialog from "./DisconnectWorkspaceIntegrationDialog.svelte";
  import { workspaceIntegrationFor } from "./definitions";
  import GranolaConnectFlow from "./GranolaConnectFlow.svelte";
  import LinearEmojiSection from "./LinearEmojiSection.svelte";
  import { useGranolaConnect } from "./useGranolaConnect.svelte";
  import { useWorkspaceIntegrationConnect } from "./useWorkspaceIntegrationConnect.svelte";
  import { useWorkspaceIntegrationLinks } from "./useWorkspaceIntegrationLinks.svelte";
  import WorkspaceIntegrationUsage from "./WorkspaceIntegrationUsage.svelte";
  import {
    integrationHeaderFacts,
    integrationTone,
    isIntegrationLive,
  } from "./workspaceIntegrationStatus";

  const DIRECTORY_HREF = "/settings/workspace/integrations";
  const FRAME_CLASS = "overflow-hidden rounded-xl border border-muted-foreground/20";
  const ACTION_CLASS =
    "h-8 rounded-full bg-brand-600 px-3 text-[13px] text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80";
  const EVERYONE_DESCRIPTIONS = {
    Github: m.settings_workspace_integrations_everyone_github(),
    Linear: m.settings_workspace_integrations_everyone_linear(),
    Granola: m.settings_workspace_integrations_everyone_granola(),
  } satisfies Record<IntegrationProviderValue, string>;
  const CONNECT_PROMPTS = {
    Github: (providerLabel: string) =>
      m.settings_workspace_integrations_connect_prompt_github({ providerLabel }),
    Linear: (providerLabel: string) =>
      m.settings_workspace_integrations_connect_prompt_linear({ providerLabel }),
    Granola: (providerLabel: string) =>
      m.settings_workspace_integrations_connect_prompt_granola({ providerLabel }),
  } satisfies Record<IntegrationProviderValue, (providerLabel: string) => string>;

  interface Props {
    provider: IntegrationProviderValue;
  }

  const { provider }: Props = $props();

  const z = useZero();
  const auth = useAuthContext();
  const extras = useMemoryExtrasRedirect(() =>
    provider === "Granola" ? DIRECTORY_HREF : undefined,
  );
  const granola = useGranolaConnect();
  const links = useWorkspaceIntegrationLinks(
    () => folders,
    () => provider,
  );
  const connect = useWorkspaceIntegrationConnect(granola);
  const integrationsQuery = useZeroQuery(() => queries.integrations.workspaceIntegrations({}));

  const definition = $derived(workspaceIntegrationFor(provider));
  const row = $derived(
    (integrationsQuery.current ?? []).find((item) => item.provider === provider) ?? null,
  );
  const live = $derived(isIntegrationLive(row));
  const settled = $derived(integrationsQuery.complete || row !== null);
  const visible = $derived(provider !== "Granola" || extras.current);

  const teamsQuery = createQuery(() =>
    linearTeamsQueryOptions({ orgId: auth.orgId, enabled: live && provider === "Linear" }),
  );
  const repositoriesQuery = createQuery(() =>
    githubRepositoriesQueryOptions({ orgId: auth.orgId, enabled: live && provider === "Github" }),
  );
  const foldersQuery = createQuery(() =>
    granolaFoldersQueryOptions({ orgId: auth.orgId, enabled: provider === "Granola" && live }),
  );
  const teams = $derived(teamsQuery.data?.teams ?? []);
  const repositories = $derived(repositoriesQuery.data?.repositories ?? []);
  const folders = $derived(foldersQuery.data?.folders ?? []);
  const catalogs = $derived({
    Linear: teamsQuery,
    Github: repositoriesQuery,
    Granola: foldersQuery,
  });
  const listStatus = $derived.by(() => {
    const catalog = catalogs[provider];

    if (links.linksFailed || catalog.isError) return "failed" as const;
    if (!links.linksComplete || catalog.isPending) return "loading" as const;

    return "ready" as const;
  });

  const linkedIds = $derived(links.linkedIdsFor(provider));
  const linkState = $derived(links.linkStateFor(provider));
  const importFor = $derived(links.importFor(provider));
  const linkedLabel = $derived(
    linkedIds.size === 0
      ? m.common_labels_none_linked()
      : m.common_counts_linked({ count: linkedIds.size }),
  );
  const circleLinks = $derived(links.circleLinksFor(provider));
  const usageLoading = $derived(!links.circleLinksComplete(provider) && circleLinks.length === 0);

  let disconnectOpen = $state(false);

  const externalNameOf = (externalId: string) =>
    provider === "Linear"
      ? (teams.find((team) => team.id === externalId)?.name ?? null)
      : (repositories.find((repository) => String(repository.id) === externalId)?.fullName ?? null);

  const toggle = (externalId: string, linked: boolean) => {
    links.toggle({ provider, externalId, externalName: externalNameOf(externalId), linked });
  };

  const commentBack = (externalId: string, enabled: boolean) => {
    links.setCommentBack({ provider, externalId, commentBack: enabled });
  };

  const confirmDisconnect = async () => {
    disconnectOpen = false;

    const { server } = z.mutate(mutators.workspaceIntegrations.disconnect({ provider }));

    gotoWithinSettings(DIRECTORY_HREF);

    const result = await server.catch((error) => ({ type: "error" as const, error }));

    if (result.type === "error") {
      toast.error(
        m.settings_workspace_integrations_disconnect_failed({
          providerLabel: integrationProviderLabel(provider),
        }),
      );
    }
  };
</script>

{#snippet headerAction()}
  <Button
    size="sm"
    class={ACTION_CLASS}
    disabled={connect.isConnecting(provider)}
    onclick={() => connect.start(definition)}
  >
    {#if connect.isConnecting(provider)}
      <LoaderCircle class="size-3.5 animate-spin" />
      {m.common_status_connecting()}
    {:else}
      {row === null ? m.common_actions_connect() : m.common_actions_reconnect()}
    {/if}
  </Button>
{/snippet}

{#snippet heading()}
  <IntegrationPageHeader
    icon={definition.icon}
    title={definition.title}
    facts={integrationHeaderFacts({ description: definition.description, row })}
    tone={integrationTone(row)}
    action={live || !settled ? undefined : headerAction}
  />
{/snippet}

{#snippet everyoneAside()}
  {#if listStatus === "ready"}
    <p class="text-xs leading-tight tabular-nums text-muted-foreground">{linkedLabel}</p>
  {/if}
{/snippet}

{#snippet everyoneList()}
  {#if provider === "Linear"}
    <LinearTeamList
      {teams}
      linkedTeamIds={linkedIds}
      isPending={links.isPending}
      status={listStatus}
      linkScope="workspace"
      chrome="bare"
      {linkState}
      {importFor}
      historyDays={links.historyDays}
      paid={links.paid}
      ontoggle={toggle}
      oncommentback={commentBack}
      onhistorydays={links.setHistoryDays}
      onretry={() => void teamsQuery.refetch()}
    />
  {:else if provider === "Github"}
    <RepositoryList
      {repositories}
      linkedRepositoryIds={linkedIds}
      isPending={links.isPending}
      status={listStatus}
      linkScope="workspace"
      chrome="bare"
      {linkState}
      {importFor}
      historyDays={links.historyDays}
      paid={links.paid}
      ontoggle={toggle}
      oncommentback={commentBack}
      onhistorydays={links.setHistoryDays}
      onretry={() => void repositoriesQuery.refetch()}
    />
  {:else}
    <GranolaFolderList
      {folders}
      status={listStatus}
      scope="workspace"
      everything={links.granolaEverything}
      circles={links.circleOptions}
      choiceFor={links.granolaChoice}
      isSaving={links.isGranolaSaving}
      {importFor}
      historyDays={links.historyDays}
      paid={links.paid}
      onhistorydays={links.setHistoryDays}
      onChoose={links.chooseGranola}
      onretry={() => void foldersQuery.refetch()}
      chrome="bare"
    />
  {/if}
{/snippet}

{#if visible}
  {#if row !== null}
    <DisconnectWorkspaceIntegrationDialog
      bind:open={disconnectOpen}
      providerLabel={definition.title}
      onConfirm={() => void confirmDisconnect()}
    />
  {/if}

  {#if definition.auth === "apiKey"}
    <GranolaConnectFlow {granola} {links} {importFor} />
  {/if}

  <SettingsPageShell
    title={definition.title}
    back={{ href: DIRECTORY_HREF, label: m.common_labels_integrations() }}
    {heading}
  >
    {#if !settled}
      <div class="space-y-4">
        <Skeleton class="h-24 w-full rounded-xl" />
        <Skeleton class="h-44 w-full rounded-xl" />
      </div>
    {:else if row === null}
      <div class={FRAME_CLASS}>
        <p class="px-4 py-3 text-[13px] leading-snug text-muted-foreground">
          {CONNECT_PROMPTS[provider](definition.title)}
        </p>
      </div>
    {:else}
      <div class="space-y-4">
        <IntegrationSection
          title={m.settings_workspace_integrations_usage_title()}
          description={m.settings_workspace_integrations_usage_description({
            providerLabel: definition.title,
          })}
        >
          <WorkspaceIntegrationUsage
            {provider}
            name={definition.title}
            links={circleLinks}
            loading={usageLoading}
          />
        </IntegrationSection>

        {#if live}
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
              <ConnectorHistorySelect
                value={links.historyDays}
                paid={links.paid}
                onchange={links.setHistoryDays}
              />
            </div>

            {#if provider === "Linear"}
              <LinearEmojiSection />
            {/if}
          </IntegrationSection>

          <IntegrationSection
            title={m.settings_workspace_integrations_everyone_title()}
            description={EVERYONE_DESCRIPTIONS[provider]}
            aside={everyoneAside}
          >
            {@render everyoneList()}
          </IntegrationSection>
        {/if}

        <IntegrationSection title={m.settings_workspace_integrations_disconnect_section_title()}>
          <div class="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
            <p class="min-w-0 flex-1 basis-56 text-[13px] leading-snug text-muted-foreground">
              {m.settings_workspace_integrations_disconnect_section_description()}
            </p>
            <Button
              variant="outline"
              size="sm"
              class="ml-auto h-8 shrink-0 rounded-full px-3 text-[13px] text-destructive hover:text-destructive"
              onclick={() => (disconnectOpen = true)}
            >
              {m.settings_workspace_integrations_disconnect_provider({
                providerLabel: definition.title,
              })}
            </Button>
          </div>
        </IntegrationSection>
      </div>
    {/if}
  </SettingsPageShell>
{/if}
