<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { Array } from "effect";
  import { useChatImportActions } from "$lib/components/chatImport/chatImportActions.svelte";
  import { LOAD_FAILED_LINE } from "$lib/components/chatImport/copy";
  import { DASHBOARD_URL } from "$lib/constants";
  import ArchivesPanel from "./ArchivesPanel.svelte";
  import ExportPanel from "./ExportPanel.svelte";
  import { exportSummary } from "./exportStorage";
  import { archiveCircles, pastImports } from "./importsView";
  import JoinLinkPanel from "./JoinLinkPanel.svelte";
  import { joinLinkView } from "./joinLink";
  import LatestImportPanel from "./LatestImportPanel.svelte";
  import PastImportsPanel from "./PastImportsPanel.svelte";
  import { useChatImportHistory } from "./useChatImportHistory.svelte";
  import { useImportProviders } from "./useImportProviders.svelte";

  const providers = useImportProviders();
  const importHistory = useChatImportHistory(() => providers.enabled);
  const actions = useChatImportActions();

  const latest = $derived(importHistory.latest);
  const rows = $derived(importHistory.history);
  const summary = $derived(exportSummary(rows));
  const exportProvider = $derived(
    summary.kind === "uploaded" ? summary.provider : (latest?.provider ?? "slack"),
  );
  const showsExport = $derived(
    latest !== null && (summary.kind === "uploaded" || latest.provider === "slack"),
  );
  const exportIsLatest = $derived(
    summary.kind === "none" || (latest !== null && Array.contains(summary.importIds, latest.id)),
  );
  const joinLink = $derived(providers.has("discord") ? joinLinkView(rows, DASHBOARD_URL) : null);
  const circles = $derived(archiveCircles(rows));
  const past = $derived(pastImports(rows, latest?.id));
  const keptImport = $derived(
    latest?.status === "active" && latest.source === "export" ? latest : null,
  );
</script>

{#snippet exportPanel()}
  <ExportPanel {summary} provider={exportProvider} {keptImport} {actions} />
{/snippet}

{#if !providers.resolved || (providers.enabled && importHistory.loading)}
  <div class="flex flex-col gap-8" aria-busy="true">
    <Skeleton class="h-36 w-full rounded-xl" />
    <Skeleton class="h-28 w-full rounded-xl" />
  </div>
{:else if !providers.enabled}
  <p class="text-pretty text-[13px] text-muted-foreground">{m.settings_imports_unavailable()}</p>
{:else if importHistory.error}
  <div class="flex flex-col items-start gap-3">
    <p class="text-pretty text-[13px] text-muted-foreground" role="alert">{LOAD_FAILED_LINE}</p>
    <Button type="button" size="sm" variant="outline" onclick={() => importHistory.refetch()}>
      {m.common_actions_try_again()}
    </Button>
  </div>
{:else}
  <div class="flex flex-col gap-8">
    <LatestImportPanel row={latest} {actions} providers={providers.available} />

    {#if joinLink}
      <JoinLinkPanel link={joinLink} {actions} />
    {/if}

    {#if showsExport && exportIsLatest}
      {@render exportPanel()}
    {/if}

    {#if circles.length > 0}
      <ArchivesPanel {circles} />
    {/if}

    {#if showsExport && !exportIsLatest}
      {@render exportPanel()}
    {/if}

    {#if past.length > 0}
      <PastImportsPanel imports={past} />
    {/if}
  </div>
{/if}
