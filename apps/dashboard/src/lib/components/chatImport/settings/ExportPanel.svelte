<script lang="ts">
  import type { ChatImportActions } from "$lib/components/chatImport/chatImportActions.svelte";
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import type { ExportSummary } from "./types";
  import FileArchive from "@lucide/svelte/icons/file-archive";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { formatFileSize } from "@reintersect/ui/file-preview";
  import KeepExportSwitch from "$lib/components/chatImport/upload/KeepExportSwitch.svelte";
  import ImportConfirmDialog from "./ImportConfirmDialog.svelte";
  import ImportsPanel from "./ImportsPanel.svelte";
  import { formatImportDate } from "./importsView";

  interface KeptImport {
    readonly id: string;
    readonly keepExport: boolean;
  }

  interface Props {
    summary: ExportSummary;
    provider: ChatImportProvider;
    keptImport: KeptImport | null;
    actions: ChatImportActions;
  }

  const { summary, provider, keptImport, actions }: Props = $props();

  let deleteOpen = $state(false);

  const stored = $derived(summary.kind === "uploaded" && summary.storedFiles > 0 ? summary : null);
  const storedFiles = $derived(
    stored ? m.settings_imports_count_files({ count: stored.storedFiles }) : "",
  );
  const storedSize = $derived(stored ? formatFileSize(stored.storedBytes) : "");
  const line = $derived.by(() => {
    if (summary.kind === "none") return m.settings_imports_export_none();
    if (!stored) return m.settings_imports_export_gone();

    return m.settings_imports_export_stored({ files: storedFiles, size: storedSize });
  });
</script>

<ImportsPanel
  id="settings-imports-export"
  title={m.settings_imports_export_heading()}
  description={m.settings_imports_export_description({ provider })}
>
  <div class="flex flex-col divide-y divide-border/70">
    <p class="text-pretty px-4 py-3.5 text-[13px] leading-5 sm:px-5">{line}</p>

    {#if summary.kind === "uploaded"}
      <ul
        class="flex flex-col divide-y divide-border/70"
        aria-label={m.settings_imports_export_parts_label()}
      >
        {#each summary.parts as part (part.id)}
          <li class="flex items-center gap-3 px-4 py-3 sm:px-5">
            <FileArchive class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div class="flex min-w-0 flex-1 flex-col">
              <p class="truncate text-[13px] font-medium">{part.fileName}</p>
              <p class="text-pretty text-[12px] text-muted-foreground tabular-nums">
                {m.settings_imports_part_detail({
                  size: formatFileSize(part.sizeBytes),
                  date: formatImportDate(part.uploadedAt),
                })}
              </p>
              {#if part.failed}
                <p class="text-[12px] text-destructive">{m.settings_imports_part_failed()}</p>
              {/if}
            </div>
            <span
              class={cn(
                "shrink-0 text-[12px] tabular-nums",
                part.deletedAt === null ? "font-medium" : "text-muted-foreground",
              )}
            >
              {part.deletedAt === null
                ? m.settings_imports_part_stored()
                : m.settings_imports_part_deleted({ date: formatImportDate(part.deletedAt) })}
            </span>
          </li>
        {/each}
      </ul>
    {/if}

    {#if keptImport}
      <div class="px-4 py-3 sm:px-5">
        <KeepExportSwitch importId={keptImport.id} keepExport={keptImport.keepExport} compact />
      </div>
    {/if}

    {#if stored}
      <div class="flex flex-col items-start gap-2 px-4 py-3.5 sm:px-5">
        <Button
          variant="outline"
          size="sm"
          class="h-8 rounded-md text-[13px] text-destructive hover:text-destructive"
          disabled={actions.deletingExport}
          aria-busy={actions.deletingExport}
          onclick={() => (deleteOpen = true)}
        >
          {actions.deletingExport ? m.common_status_deleting() : m.settings_imports_delete_cta()}
        </Button>
        {#if stored.stillReading}
          <p class="text-pretty text-[12px] text-muted-foreground">
            {m.settings_imports_delete_pending_note()}
          </p>
        {/if}
      </div>

      <ImportConfirmDialog
        bind:open={deleteOpen}
        title={m.settings_imports_delete_title({ provider })}
        description={m.settings_imports_delete_description({ files: storedFiles, size: storedSize })}
        keepLabel={m.common_actions_cancel()}
        confirmLabel={m.settings_imports_delete_confirm()}
        onConfirm={() => actions.deleteExport(stored.storedImportIds)}
      />
    {/if}
  </div>
</ImportsPanel>
