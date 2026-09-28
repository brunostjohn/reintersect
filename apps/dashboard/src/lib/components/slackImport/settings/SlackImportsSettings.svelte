<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import { LOAD_FAILED_LINE } from "$lib/components/slackImport/copy";
  import { useSlackImportActions } from "$lib/components/slackImport/slackImportActions.svelte";
  import { useSlackImportFlag } from "$lib/components/slackImport/useSlackImportFlag.svelte";
  import ArchivesPanel from "./ArchivesPanel.svelte";
  import ExportPanel from "./ExportPanel.svelte";
  import { exportSummary } from "./exportStorage";
  import { archiveCircles, pastImports } from "./importsView";
  import LatestImportPanel from "./LatestImportPanel.svelte";
  import PastImportsPanel from "./PastImportsPanel.svelte";
  import { useSlackImportHistory } from "./useSlackImportHistory.svelte";

  const flag = useSlackImportFlag();
  const importHistory = useSlackImportHistory(() => flag.flagValue === true);
  const actions = useSlackImportActions();

  const latest = $derived(importHistory.latest);
  const rows = $derived(importHistory.history);
  const summary = $derived(exportSummary(rows));
  const circles = $derived(archiveCircles(rows));
  const past = $derived(pastImports(rows, latest?.id));
  const keptImport = $derived(
    latest?.status === "active" && latest.source === "export" ? latest : null,
  );
</script>

{#if !flag.flagResolved || (flag.flagValue && importHistory.loading)}
  <div class="flex flex-col gap-8" aria-busy="true">
    <Skeleton class="h-36 w-full rounded-xl" />
    <Skeleton class="h-28 w-full rounded-xl" />
  </div>
{:else if !flag.flagValue}
  <p class="text-pretty text-[13px] text-muted-foreground">{m.settings_imports_unavailable()}</p>
{:else if importHistory.error}
  <p class="text-pretty text-[13px] text-muted-foreground" role="alert">{LOAD_FAILED_LINE}</p>
{:else}
  <div class="flex flex-col gap-8">
    <LatestImportPanel row={latest} {actions} />

    {#if latest}
      <ExportPanel {summary} {keptImport} {actions} />
    {/if}

    {#if circles.length > 0}
      <ArchivesPanel {circles} />
    {/if}

    {#if past.length > 0}
      <PastImportsPanel imports={past} />
    {/if}
  </div>
{/if}
