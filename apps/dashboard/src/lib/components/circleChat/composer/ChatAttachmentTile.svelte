<script lang="ts">
  import type { ChatComposerAttachment } from "./chatComposerAttachments.svelte";
  import FileTextIcon from "@lucide/svelte/icons/file-text";
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import VideoIcon from "@lucide/svelte/icons/video";
  import XIcon from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
  import { syncShimmerPhase } from "@reintersect/ui";
  import { FileTypeIcon, FileTypeTag } from "@reintersect/ui/file-type-icon";
  import { formatAttachmentSize } from "$lib/components/agents/model";

  interface Props {
    attachment: ChatComposerAttachment;
    onremove: () => void;
    onretry: () => void;
  }

  const { attachment, onremove, onretry }: Props = $props();

  const QUEUED_PROGRESS_PERCENT = 4;

  const failed = $derived(attachment.status === "failed");
  const working = $derived(attachment.status === "queued" || attachment.status === "uploading");
  const retryable = $derived(failed && attachment.file !== undefined);
  const name = $derived(
    attachment.kind === "longText"
      ? attachment.excerpt || m.circle_chat_composer_pasted_text()
      : attachment.fileName,
  );
  const detail = $derived(
    attachment.durationMs === undefined
      ? formatAttachmentSize(attachment.fileSize)
      : formatVideoTimestamp(attachment.durationMs),
  );
  const title = $derived.by(() => {
    const { fileName } = attachment;
    if (failed) return m.circle_chat_composer_attachment_failed_title({ fileName });
    if (working) return m.circle_chat_composer_attachment_uploading_title({ fileName });

    return fileName;
  });
</script>

{#snippet progress()}
  {#if working}
    <div aria-hidden="true" class="absolute inset-x-0 bottom-0 h-0.5 bg-border/70">
      {#if attachment.progress === null}
        <div class="shimmer-block h-full w-full bg-primary/50" {@attach syncShimmerPhase}></div>
      {:else}
        <div
          class="h-full bg-primary transition-[width]"
          style:width="{Math.max(QUEUED_PROGRESS_PERCENT, attachment.progress)}%"
        ></div>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet retryButton(overlay: boolean)}
  <button
    type="button"
    class={[
      "grid shrink-0 place-items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
      overlay
        ? "size-7 bg-background/85 text-foreground shadow-sm hover:bg-background"
        : "size-7 text-muted-foreground hover:bg-muted hover:text-foreground max-md:size-8",
    ]}
    aria-label={m.circle_chat_composer_retry_attachment({ fileName: attachment.fileName })}
    onclick={onretry}
  >
    <RefreshCwIcon class="size-3.5" />
  </button>
{/snippet}

{#snippet leading()}
  <div
    class="relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-background/70"
  >
    {#if attachment.kind === "longText"}
      <FileTextIcon class="size-4 text-muted-foreground" />
    {:else if attachment.kind === "video" && attachment.posterUrl}
      <img
        class={["size-full object-cover transition-opacity", working && "opacity-70"]}
        src={attachment.posterUrl}
        alt=""
        draggable="false"
      >
    {:else if attachment.kind === "video"}
      <VideoIcon class="size-4 text-muted-foreground" />
    {:else}
      <FileTypeIcon fileName={attachment.fileName} mimeType={attachment.mimeType} size={16} />
    {/if}
  </div>
{/snippet}

{#if attachment.kind === "image"}
  <div
    class={[
      "relative size-16 overflow-hidden rounded-xl border bg-muted/45 transition-colors",
      failed ? "border-destructive/60" : "border-border/70",
    ]}
    {title}
  >
    {#if attachment.previewUrl}
      <img
        class={["size-full object-cover transition-opacity", (working || failed) && "opacity-60"]}
        src={attachment.previewUrl}
        alt={attachment.fileName}
        draggable="false"
      >
    {/if}
    {@render progress()}
    {#if retryable}
      <div class="absolute inset-0 grid place-items-center">{@render retryButton(true)}</div>
    {/if}
  </div>
{:else}
  <div
    class={[
      "relative flex h-16 w-56 items-center gap-2.5 overflow-hidden rounded-xl border bg-muted/45 py-2 pr-2 pl-3 transition-colors",
      failed ? "border-destructive/60" : "border-border/70",
    ]}
    {title}
  >
    {@render leading()}
    <div class="min-w-0 flex-1">
      <div class="flex min-w-0 items-center">
        <div class="truncate text-[13px] font-medium">{name}</div>
        {#if attachment.kind === "file"}
          <FileTypeTag
            fileName={attachment.fileName}
            mimeType={attachment.mimeType}
            class="ml-1.5"
          />
        {/if}
      </div>
      {#if failed}
        <div class="truncate text-[11px] text-destructive">{m.common_status_upload_failed()}</div>
      {:else if attachment.kind === "longText"}
        <div class="truncate text-[11px] text-muted-foreground">
          {m.circle_chat_composer_pasted_text()}
          ·
          {m.circle_chat_composer_pasted_text_lines({ count: attachment.lineCount ?? 1 })}
        </div>
      {:else}
        <div class="truncate text-[11px] text-muted-foreground tabular-nums">{detail}</div>
      {/if}
    </div>
    {#if retryable}
      {@render retryButton(false)}
    {/if}
    {@render progress()}
  </div>
{/if}

<button
  type="button"
  class="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [@media(hover:none)]:opacity-100"
  aria-label={m.circle_chat_composer_remove_attachment({ fileName: attachment.fileName })}
  onclick={onremove}
>
  <XIcon class="size-3" />
</button>
