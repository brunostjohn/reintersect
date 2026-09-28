<script module lang="ts">
  import type { SlackExportUploadFailureReason } from "$lib/analytics/types";
  import type { SlackImportExportPartRow } from "$lib/components/slackImport/types";
  import type { ExportPartRowStatus } from "./ExportPartRow.svelte";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";
  import { importFailureLine } from "$lib/components/slackImport/copy";
  import { isRetryable, type UploadPart } from "./exportUploads.svelte";
  import { fileIdentity, sameExportPart } from "./validateExportFile";

  const REJECTION_LINES: Record<SlackExportUploadFailureReason, string> = {
    not_zip: m.slack_import_upload_rejected_not_zip(),
    empty: m.slack_import_upload_rejected_empty(),
    too_large: m.slack_import_upload_rejected_too_large(),
    reserve: m.slack_import_upload_rejected_reserve(),
    upload: m.slack_import_upload_rejected_upload(),
    complete: m.slack_import_upload_rejected_complete(),
  };

  interface PartRowView {
    readonly key: string;
    readonly fileName: string;
    readonly sizeBytes: number;
    readonly status: ExportPartRowStatus;
    readonly progress: number;
    readonly detail?: string;
    readonly local?: UploadPart;
  }

  const serverFailureLine = (part: SlackImportExportPartRow) =>
    importFailureLine({ stage: "export", code: part.failureCode });

  const localRow = (
    part: UploadPart,
    serverParts: ReadonlyArray<SlackImportExportPartRow>,
  ): PartRowView => {
    const base = {
      key: part.key,
      ...fileIdentity(part.file),
      progress: part.progress,
      local: part,
    };
    const serverFailure = Array.findFirst(
      serverParts,
      (candidate) => candidate.id === part.partId && candidate.status === "failed",
    );

    if (part.state === "failed") {
      return {
        ...base,
        status: "failed",
        detail: part.reason ? REJECTION_LINES[part.reason] : undefined,
      };
    }
    if (part.state !== "done") return { ...base, status: part.state };
    if (Option.isSome(serverFailure)) {
      return { ...base, status: "failed", detail: serverFailureLine(serverFailure.value) };
    }

    return { ...base, status: "uploaded" };
  };

  const serverRow = (part: SlackImportExportPartRow): PartRowView => {
    const base = {
      key: part.id,
      fileName: part.fileName,
      sizeBytes: part.sizeBytes,
      progress: 0,
    };

    if (part.status === "reserved")
      return { ...base, status: "stopped", detail: m.slack_import_upload_stopped() };
    if (part.status === "failed") {
      return { ...base, status: "failed", detail: serverFailureLine(part) };
    }

    return { ...base, status: "uploaded" };
  };

  interface ShadowOptions {
    readonly part: SlackImportExportPartRow;
    readonly local: ReadonlyArray<UploadPart>;
    readonly serverParts: ReadonlyArray<SlackImportExportPartRow>;
  }

  const isShadowed = ({ part, local, serverParts }: ShadowOptions) =>
    Array.some(
      local,
      (upload) => upload.partId === part.id || sameExportPart(part, fileIdentity(upload.file)),
    ) ||
    (part.status === "reserved" &&
      Array.some(
        serverParts,
        (other) =>
          other.status !== "reserved" && other.status !== "failed" && sameExportPart(other, part),
      ));
</script>

<script lang="ts">
  import Upload from "@lucide/svelte/icons/upload";
  import { Button, cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import ExportPartRow from "./ExportPartRow.svelte";
  import { exportUploads } from "./exportUploads.svelte";
  import KeepExportSwitch from "./KeepExportSwitch.svelte";

  interface Props {
    importId: string;
    compact?: boolean;
  }

  const { importId, compact = false }: Props = $props();

  const currentQuery = useZeroQuery(() => queries.slackImports.current({}));

  let dragging = $state(false);
  let input = $state<HTMLInputElement>();

  const serverParts = $derived(
    Array.filter(currentQuery.current?.exportParts ?? [], (part) => part.importId === importId),
  );
  const keepExport = $derived(
    currentQuery.current?.id === importId ? currentQuery.current.keepExport : true,
  );
  const localParts = $derived(exportUploads.partsFor(importId));
  const rows = $derived([
    ...Array.map(localParts, (part) => localRow(part, serverParts)),
    ...Array.map(
      Array.filter(serverParts, (part) => !isShadowed({ part, local: localParts, serverParts })),
      serverRow,
    ),
  ]);

  const addFiles = (files: FileList | null | undefined) => {
    if (!files || files.length === 0) return;

    exportUploads.add({ importId, files: Array.fromIterable(files), serverParts });
  };

  const onDragOver = (event: DragEvent) => {
    event.preventDefault();
    dragging = true;
  };

  const onDragLeave = (event: DragEvent & { currentTarget: HTMLElement }) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
      return;
    }

    dragging = false;
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    dragging = false;
    addFiles(event.dataTransfer?.files);
  };

  const onPicked = (event: Event & { currentTarget: HTMLInputElement }) => {
    addFiles(event.currentTarget.files);
    event.currentTarget.value = "";
  };
</script>

<div class="flex flex-col gap-3">
  <section
    aria-label={m.slack_import_upload_drop_title()}
    class={cn(
      "flex rounded-xl border border-dashed border-border transition-colors",
      compact
        ? "items-center justify-between gap-3 px-4 py-3"
        : "flex-col items-center gap-3 px-6 py-8 text-center",
      dragging && "bg-muted/40",
    )}
    ondragenter={onDragOver}
    ondragover={onDragOver}
    ondragleave={onDragLeave}
    ondrop={onDrop}
  >
    <div class={cn("flex min-w-0 gap-3", compact ? "items-center" : "flex-col items-center")}>
      <Upload class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div class="flex min-w-0 flex-col gap-0.5">
        <p class="text-sm font-medium">
          <span class="hidden sm:inline">{m.slack_import_upload_drop_title()}</span>
          <span class="sm:hidden">{m.slack_import_upload_pick_title()}</span>
        </p>
        {#if !compact}
          <p class="text-pretty text-[13px] text-muted-foreground">
            {m.slack_import_upload_drop_hint()}
          </p>
        {/if}
      </div>
    </div>
    <Button
      variant="outline"
      size="sm"
      class="h-8 shrink-0 rounded-md text-[13px]"
      onclick={() => input?.click()}
    >
      {m.slack_import_upload_choose_files()}
    </Button>
    <input
      bind:this={input}
      class="sr-only"
      type="file"
      accept=".zip"
      multiple
      tabindex="-1"
      aria-hidden="true"
      onchange={onPicked}
    >
  </section>

  <KeepExportSwitch {importId} {keepExport} {compact} />

  {#if rows.length > 0}
    <ul class="flex flex-col gap-3" aria-label={m.slack_import_upload_parts_label()}>
      {#each rows as row (row.key)}
        {@const local = row.local}
        <ExportPartRow
          fileName={row.fileName}
          sizeBytes={row.sizeBytes}
          status={row.status}
          progress={row.progress}
          detail={row.detail}
          onRetry={local && isRetryable(local) ? () => exportUploads.retry(local.key) : undefined}
          onRemove={local?.state === "failed" ? () => exportUploads.remove(local.key) : undefined}
        />
      {/each}
    </ul>
  {/if}
</div>
