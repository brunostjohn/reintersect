<script lang="ts">
  import type { ReviewComment } from "$lib/components/agents/panel/review";
  import type { ComposerAttachment, ComposerAttachments } from "./composerAttachments.svelte";
  import MessageSquareTextIcon from "@lucide/svelte/icons/message-square-text";
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import VideoIcon from "@lucide/svelte/icons/video";
  import XIcon from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
  import { Button } from "@reintersect/ui";
  import { FileTypeIcon, FileTypeTag } from "@reintersect/ui/file-type-icon";
  import { flip } from "svelte/animate";
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
  import { attachmentTypeLabel, formatAttachmentSize } from "$lib/components/agents/model";
  import { lineLabel } from "$lib/components/agents/panel/review";
  import { layoutMove, reveal } from "$lib/components/agents/queue/queueMotion.svelte";
  import { dissolveImageTile } from "$lib/motion/smokyDissolve";
  import { attachmentArrive, attachmentLeave } from "./attachmentMotion.svelte";

  const TILE_RADIUS_PX = 12;
  const QUEUED_PROGRESS_PERCENT = 4;

  interface Props {
    attachments: ComposerAttachments;
    dropActive?: boolean;
    reviewComments?: ReadonlyArray<ReviewComment>;
    onOpenReviewComment?: (id: string) => void;
    onRemoveReviewComment?: (id: string) => void;
  }

  const {
    attachments,
    dropActive = false,
    reviewComments = [],
    onOpenReviewComment,
    onRemoveReviewComment,
  }: Props = $props();

  const reviewCommentTitle = (comment: ReviewComment) =>
    m.agents_attachment_rail_review_comment({
      path: comment.path,
      line: lineLabel(comment),
      body: comment.body,
    });

  const reviewCommentName = (comment: ReviewComment) =>
    comment.path.slice(comment.path.lastIndexOf("/") + 1);

  const reviewCommentFile = (comment: ReviewComment) =>
    `${reviewCommentName(comment)}:${lineLabel(comment)}`;

  const dissolving = new SvelteSet<string>();
  const tileHosts = new SvelteMap<string, HTMLElement>();

  const trackTile = (localId: string) => (node: HTMLElement) => {
    tileHosts.set(localId, node);

    return () => {
      tileHosts.delete(localId);
    };
  };

  const removeAttachment = async (localId: string) => {
    const host = tileHosts.get(localId);
    const image = host?.querySelector("img") ?? null;

    if (host === undefined || image === null) {
      await attachments.remove(localId);
      return;
    }

    dissolving.add(localId);
    await dissolveImageTile({ host, image, radiusPx: TILE_RADIUS_PX });
    await attachments.remove(localId);
  };

  const tileTitle = (attachment: ComposerAttachment) => {
    if (attachment.status !== "failed") return attachment.fileName;

    return attachment.file === undefined
      ? m.agents_attachment_rail_unfinished_title({ fileName: attachment.fileName })
      : m.agents_attachment_rail_failed_title({ fileName: attachment.fileName });
  };
</script>

{#snippet progressBar(active: boolean, percent: number)}
  <div
    aria-hidden="true"
    class={[
      "bg-border/70 absolute inset-x-0 bottom-0 h-0.5 transition-opacity",
      !active && "opacity-0",
    ]}
  >
    <div class="bg-primary h-full transition-[width]" style:width="{percent}%"></div>
  </div>
{/snippet}

{#snippet retryControl(attachment: ComposerAttachment)}
  {#if attachment.status === "failed" && attachment.file !== undefined}
    <div class="bg-background/60 absolute inset-0 grid place-items-center">
      <Button
        size="icon"
        variant="secondary"
        class="size-7 rounded-full"
        aria-label={m.agents_attachment_rail_retry({ fileName: attachment.fileName })}
        onclick={() => attachments.retry(attachment.localId)}
      >
        <RefreshCwIcon class="size-3.5" />
      </Button>
    </div>
  {/if}
{/snippet}

{#snippet videoTile(attachment: ComposerAttachment, active: boolean, percent: number)}
  <div
    {@attach trackTile(attachment.localId)}
    class={[
      "bg-muted/45 relative size-16 overflow-hidden rounded-xl border transition-colors",
      attachment.status === "failed" ? "border-destructive/60" : "border-border/70",
    ]}
    title={tileTitle(attachment)}
  >
    {#if attachment.posterUrl}
      <img
        class={["size-full object-cover transition-opacity", active && "opacity-60"]}
        src={attachment.posterUrl}
        alt={attachment.fileName}
      >
    {:else}
      <span
        role="img"
        aria-label={attachment.fileName}
        class="text-muted-foreground grid size-full place-items-center"
      >
        <VideoIcon class="size-5" />
      </span>
    {/if}
    {#if attachment.durationMs !== undefined}
      <span
        class="bg-foreground/75 text-background absolute right-1 bottom-1.5 rounded-full px-1.5 text-[11px] leading-4 font-medium tabular-nums"
      >
        {formatVideoTimestamp(attachment.durationMs)}
      </span>
    {/if}
    {@render progressBar(active, percent)}
    {@render retryControl(attachment)}
  </div>
{/snippet}

{#if attachments.items.length > 0 || reviewComments.length > 0 || dropActive}
  <div transition:reveal>
    {#if attachments.items.length > 0 || reviewComments.length > 0}
      <ul
        class="flex max-h-40 flex-wrap gap-2 overflow-y-auto overscroll-contain px-3 pt-3"
        aria-label={m.agents_attachment_rail_label()}
      >
        {#each reviewComments as comment, index (comment.id)}
          <li
            class="group relative"
            animate:flip={layoutMove()}
            in:attachmentArrive={{ index }}
            out:attachmentLeave={{ contentHidden: false }}
            data-review-comment-tile={comment.id}
          >
            <button
              type="button"
              class="bg-muted/45 border-border/70 hover:bg-muted/70 focus-visible:ring-ring relative flex h-16 w-52 items-center gap-2.5 overflow-hidden rounded-xl border px-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
              title={reviewCommentTitle(comment)}
              aria-label={reviewCommentTitle(comment)}
              onclick={() => onOpenReviewComment?.(comment.id)}
            >
              <span
                class="bg-background/70 text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg"
              >
                <MessageSquareTextIcon class="size-4" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="flex min-w-0 font-mono text-[12px] font-medium">
                  <span class="truncate">{reviewCommentName(comment)}</span>
                  <span class="shrink-0">:{lineLabel(comment)}</span>
                </span>
                <span class="text-muted-foreground block truncate text-[11px]">{comment.body}</span>
              </span>
            </button>
            <button
              type="button"
              class="bg-primary text-primary-foreground focus-visible:ring-ring absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:outline-none [@media(hover:none)]:opacity-100"
              aria-label={m.agents_attachment_rail_remove_review_comment({ line: reviewCommentFile(comment) })}
              onclick={() => onRemoveReviewComment?.(comment.id)}
            >
              <XIcon class="size-3" />
            </button>
          </li>
        {/each}
        {#each attachments.items as attachment, index (attachment.localId)}
          {@const failed = attachment.status === "failed"}
          {@const active = attachment.status === "queued" || attachment.status === "uploading"}
          {@const percent =
            attachment.status === "queued" ? QUEUED_PROGRESS_PERCENT : attachment.progress}
          <li
            class="group relative"
            animate:flip={layoutMove()}
            in:attachmentArrive={{ index }}
            out:attachmentLeave={{ contentHidden: dissolving.has(attachment.localId) }}
            onoutroend={() => dissolving.delete(attachment.localId)}
          >
            {#if attachment.previewUrl}
              <div
                {@attach trackTile(attachment.localId)}
                class={[
                  "bg-muted/45 relative size-16 overflow-hidden rounded-xl border transition-colors",
                  failed ? "border-destructive/60" : "border-border/70",
                ]}
              >
                <img
                  class={["size-full object-cover transition-opacity", active && "opacity-60"]}
                  src={attachment.previewUrl}
                  alt={attachment.fileName}
                  title={tileTitle(attachment)}
                >
                {@render progressBar(active, percent)}
                {@render retryControl(attachment)}
              </div>
            {:else if attachment.mimeType.startsWith("video/")}
              {@render videoTile(attachment, active, percent)}
            {:else}
              <div
                class={[
                  "bg-muted/45 relative flex h-16 w-40 items-center gap-2.5 overflow-hidden rounded-xl border px-3 transition-colors",
                  failed ? "border-destructive/60" : "border-border/70",
                ]}
                title={tileTitle(attachment)}
              >
                <div class="bg-background/70 grid size-9 shrink-0 place-items-center rounded-lg">
                  <FileTypeIcon
                    fileName={attachment.fileName}
                    mimeType={attachment.mimeType}
                    size={16}
                  />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex min-w-0 items-center">
                    <div class="truncate text-[13px] font-medium">{attachment.fileName}</div>
                    <FileTypeTag
                      fileName={attachment.fileName}
                      mimeType={attachment.mimeType}
                      class="ml-1.5"
                    />
                  </div>
                  {#if failed}
                    <div class="text-destructive text-[11px]">
                      {m.common_status_upload_failed()}
                    </div>
                  {:else}
                    <div class="text-muted-foreground text-[11px]">
                      {attachmentTypeLabel(attachment.fileName, attachment.mimeType)}
                      ·
                      {formatAttachmentSize(attachment.fileSize)}
                    </div>
                  {/if}
                </div>
                {@render progressBar(active, percent)}
                {@render retryControl(attachment)}
              </div>
            {/if}

            {#if !dissolving.has(attachment.localId)}
              <button
                type="button"
                class="bg-primary text-primary-foreground focus-visible:ring-ring absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:outline-none [@media(hover:none)]:opacity-100"
                aria-label={m.agents_attachment_rail_remove({ fileName: attachment.fileName })}
                onclick={() => void removeAttachment(attachment.localId)}
              >
                <XIcon class="size-3" />
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    {#if dropActive}
      <p class="text-muted-foreground px-3 pt-3 text-xs" transition:reveal>
        {m.agents_attachment_rail_drop_to_attach()}
      </p>
    {/if}
  </div>
{/if}
