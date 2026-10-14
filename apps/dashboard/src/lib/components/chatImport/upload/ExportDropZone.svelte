<script module lang="ts">
  import type {
    ChatImportExportPartRow,
    ChatImportProvider,
  } from "$lib/components/chatImport/types";
  import type { ExportPartRowStatus } from "./ExportPartRow.svelte";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";
  import { partFailureLine, REJECTION_LINES } from "./exportCopy";
  import { isRetryable, type UploadPart } from "./exportUploads.svelte";
  import { fileIdentity, sameExportPart } from "./validateExportFile";

  interface PartRowView {
    readonly key: string;
    readonly fileName: string;
    readonly sizeBytes: number;
    readonly status: ExportPartRowStatus;
    readonly progress: number;
    readonly detail?: string;
    readonly local?: UploadPart;
  }

  const localRow = (
    part: UploadPart,
    serverParts: ReadonlyArray<ChatImportExportPartRow>,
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
        detail: part.reason ? REJECTION_LINES[part.provider][part.reason] : undefined,
      };
    }
    if (part.state !== "done") return { ...base, status: part.state };
    if (Option.isSome(serverFailure)) {
      return {
        ...base,
        status: "failed",
        detail: partFailureLine(part.provider, serverFailure.value),
      };
    }

    return { ...base, status: "uploaded" };
  };

  const serverRow = (part: ChatImportExportPartRow, provider: ChatImportProvider): PartRowView => {
    const base = {
      key: part.id,
      fileName: part.fileName,
      sizeBytes: part.sizeBytes,
      progress: 0,
    };

    if (part.status === "reserved")
      return { ...base, status: "stopped", detail: m.chat_import_upload_stopped() };
    if (part.status === "failed") {
      return { ...base, status: "failed", detail: partFailureLine(provider, part) };
    }

    return { ...base, status: "uploaded" };
  };

  interface ShadowOptions {
    readonly part: ChatImportExportPartRow;
    readonly local: ReadonlyArray<UploadPart>;
    readonly serverParts: ReadonlyArray<ChatImportExportPartRow>;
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
  import { acceptDrag } from "$lib/dnd/dropRule";
  import ExportPartRow from "./ExportPartRow.svelte";
  import { DROP_ZONE_COPY } from "./exportCopy";
  import { exportUploads } from "./exportUploads.svelte";
  import KeepExportSwitch from "./KeepExportSwitch.svelte";
  import { exportFileAccept } from "./validateExportFile";

  interface Props {
    importId: string;
    provider?: ChatImportProvider;
    compact?: boolean;
  }

  const { importId, provider: knownProvider, compact = false }: Props = $props();

  const currentQuery = useZeroQuery(() => queries.chatImports.current({}));

  let dragging = $state(false);
  let input = $state<HTMLInputElement>();

  const serverParts = $derived(
    Array.filter(currentQuery.current?.exportParts ?? [], (part) => part.importId === importId),
  );
  const row = $derived(currentQuery.current?.id === importId ? currentQuery.current : undefined);
  const keepExport = $derived(row?.keepExport ?? true);
  const provider = $derived(knownProvider ?? row?.provider ?? "slack");
  const copy = $derived(DROP_ZONE_COPY[provider]);
  const localParts = $derived(exportUploads.partsFor(importId));
  const rows = $derived([
    ...Array.map(localParts, (part) => localRow(part, serverParts)),
    ...Array.map(
      Array.filter(serverParts, (part) => !isShadowed({ part, local: localParts, serverParts })),
      (part) => serverRow(part, provider),
    ),
  ]);

  const addFiles = (files: FileList | null | undefined) => {
    if (!files || files.length === 0) return;

    exportUploads.add({ importId, provider, files: Array.fromIterable(files), serverParts });
  };

  const onDragOver = (event: DragEvent) => {
    if (acceptDrag(event, "files")) dragging = true;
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
    aria-label={copy.dropTitle}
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
          <span class="hidden sm:inline">{copy.dropTitle}</span>
          <span class="sm:hidden">{copy.pickTitle}</span>
        </p>
        {#if !compact}
          <p class="text-pretty text-[13px] text-muted-foreground">
            {copy.hint}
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
      {m.chat_import_upload_choose_files()}
    </Button>
    <input
      bind:this={input}
      class="sr-only"
      type="file"
      accept={exportFileAccept(provider)}
      multiple
      tabindex="-1"
      aria-hidden="true"
      onchange={onPicked}
    >
  </section>

  <KeepExportSwitch {importId} {keepExport} {compact} />

  {#if rows.length > 0}
    <ul class="flex flex-col gap-3" aria-label={m.chat_import_upload_parts_label()}>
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
