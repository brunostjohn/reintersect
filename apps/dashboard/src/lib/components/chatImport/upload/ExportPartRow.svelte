<script module lang="ts">
  import { m } from "@reintersect/copy/messages";

  export type ExportPartRowStatus = "queued" | "uploading" | "uploaded" | "stopped" | "failed";

  const MIB = 1024 ** 2;
  const GIB = 1024 ** 3;
  const formatPartSize = (bytes: number) =>
    bytes >= GIB
      ? m.chat_import_upload_size_gb({ size: (bytes / GIB).toFixed(1) })
      : m.chat_import_upload_size_mb({ size: Math.max(1, Math.round(bytes / MIB)) });
</script>

<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import FileArchive from "@lucide/svelte/icons/file-archive";
  import X from "@lucide/svelte/icons/x";
  import { Button, cn, Progress } from "@reintersect/ui";
  import ExportFlagText from "$lib/components/chatImport/discord/connect/ExportFlagText.svelte";

  interface Props {
    fileName: string;
    sizeBytes: number;
    status: ExportPartRowStatus;
    progress?: number;
    detail?: string;
    onRetry?: () => void;
    onRemove?: () => void;
  }

  const { fileName, sizeBytes, status, progress = 0, detail, onRetry, onRemove }: Props = $props();

  const working = $derived(status === "queued" || status === "uploading");
</script>

<li class="flex min-w-0 flex-col gap-1.5 text-[13px]">
  <div class="flex min-w-0 items-center gap-2.5">
    <FileArchive class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    <span class="min-w-0 flex-1 truncate font-medium" title={fileName}>{fileName}</span>
    <span class="shrink-0 tabular-nums text-muted-foreground">{formatPartSize(sizeBytes)}</span>

    {#if status === "queued"}
      <span class="shrink-0 text-muted-foreground">{m.chat_import_upload_waiting()}</span>
    {:else if status === "uploading"}
      <span class="w-9 shrink-0 text-right tabular-nums text-muted-foreground">{progress}%</span>
    {:else if status === "uploaded"}
      <span class="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
        <Check class="size-3.5" aria-hidden="true" />
        {m.chat_import_upload_uploaded()}
      </span>
    {/if}

    {#if onRetry}
      <Button
        variant="outline"
        size="sm"
        class="h-7 shrink-0 rounded-md px-2.5 text-[12px]"
        onclick={onRetry}
      >
        {m.common_actions_try_again()}
      </Button>
    {/if}

    {#if onRemove}
      <button
        type="button"
        class="-mr-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={m.chat_import_upload_remove({ fileName })}
        onclick={onRemove}
      >
        <X class="size-3.5" aria-hidden="true" />
      </button>
    {/if}
  </div>

  {#if working}
    <Progress
      value={status === "uploading" ? progress : 0}
      class="h-1 bg-muted"
      aria-label={m.chat_import_upload_progress({ fileName })}
    />
  {/if}

  {#if detail}
    <p
      class={cn(
        "pl-[26px] text-pretty text-[12px] leading-4",
        status === "failed" ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <ExportFlagText text={detail} />
    </p>
  {/if}
</li>
