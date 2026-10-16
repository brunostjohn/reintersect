<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useConnectionCallbackToasts } from "$lib/components/connections";
  import { ConnectionsSkeleton } from "$lib/components/ui/settings/parts/connections";
  import {
    IntegrationDirectoryRow,
    IntegrationSection,
  } from "$lib/components/ui/settings/parts/integrations";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { useMemoryExtrasFeature } from "$lib/hooks";
  import { providerHref, WORKSPACE_INTEGRATIONS } from "./definitions";
  import GranolaConnectFlow from "./GranolaConnectFlow.svelte";
  import { InstalledAppsSection } from "./installedApps";
  import { McpServersSection } from "./mcpServers";
  import { useGranolaConnect } from "./useGranolaConnect.svelte";
  import { useWorkspaceIntegrationConnect } from "./useWorkspaceIntegrationConnect.svelte";
  import { useWorkspaceIntegrationLinks } from "./useWorkspaceIntegrationLinks.svelte";
  import { integrationDirectoryDetail } from "./workspaceIntegrationStatus";

  const FRAME_CLASS = "overflow-hidden rounded-xl border border-muted-foreground/20";
  const CONNECT_CLASS =
    "h-8 rounded-full bg-brand-600 px-3 text-[13px] text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80";

  interface Props {
    platform?: boolean;
  }

  const { platform = false }: Props = $props();

  const extras = useMemoryExtrasFeature();
  const granola = useGranolaConnect();
  const links = useWorkspaceIntegrationLinks(
    () => granola.folders,
    () => "Granola",
  );
  const connect = useWorkspaceIntegrationConnect(granola);
  const integrationsQuery = useZeroQuery(() => queries.integrations.workspaceIntegrations({}));

  const granolaImportFor = links.importFor("Granola");

  const rowsByProvider = $derived(
    new Map((integrationsQuery.current ?? []).map((row) => [row.provider, row])),
  );
  const listed = $derived(
    WORKSPACE_INTEGRATIONS.filter((definition) => extras.current || definition.auth === "oauth"),
  );
  const rows = $derived(
    listed.map((definition) => {
      const row = rowsByProvider.get(definition.provider) ?? null;
      const circleCount = new Set(
        links.circleLinksFor(definition.provider).map((link) => link.teamId),
      ).size;
      const href = row === null ? undefined : providerHref(definition.provider);

      return {
        definition,
        href,
        detail: integrationDirectoryDetail({
          description: definition.description,
          row,
          circleCount,
        }),
        onclick:
          href === undefined
            ? undefined
            : (event: MouseEvent) => navigateWithinSettings(event, href),
      };
    }),
  );
  const loading = $derived(!integrationsQuery.complete && rowsByProvider.size === 0);

  useConnectionCallbackToasts();
</script>

{#snippet builtIn(framed: boolean)}
  {#if loading}
    <div class={framed ? FRAME_CLASS : undefined}>
      <ConnectionsSkeleton rows={listed.length} />
    </div>
  {:else}
    <div class={cn(framed && FRAME_CLASS, "divide-y divide-muted-foreground/20")}>
      {#each rows as row (row.definition.provider)}
        {#snippet connectAction()}
          <Button
            size="sm"
            class={CONNECT_CLASS}
            disabled={connect.isConnecting(row.definition.provider)}
            onclick={() => connect.start(row.definition)}
          >
            {#if connect.isConnecting(row.definition.provider)}
              <LoaderCircle class="size-3.5 animate-spin" />
              {m.common_status_connecting()}
            {:else}
              {m.common_actions_connect()}
            {/if}
          </Button>
        {/snippet}

        <IntegrationDirectoryRow
          icon={row.definition.icon}
          title={row.definition.title}
          detail={row.detail}
          href={row.href}
          onclick={row.onclick}
          action={row.href === undefined ? connectAction : undefined}
        />
      {/each}
    </div>
  {/if}
{/snippet}

{#if extras.current}
  <GranolaConnectFlow {granola} {links} importFor={granolaImportFor} />
{/if}

<SettingsPageShell
  title={m.common_labels_integrations()}
  description={m.settings_workspace_integrations_directory_description()}
>
  {#if platform}
    <div class="space-y-4">
      <IntegrationSection title={m.settings_workspace_integrations_built_in_title()}>
        {@render builtIn(false)}
      </IntegrationSection>
      <InstalledAppsSection />
      <McpServersSection />
    </div>
  {:else}
    {@render builtIn(true)}
  {/if}
</SettingsPageShell>
