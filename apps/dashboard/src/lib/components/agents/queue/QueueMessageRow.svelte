<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { QueuedMessageItem } from "$lib/components/agents/hooks";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import FileIcon from "@lucide/svelte/icons/file";
  import GripVerticalIcon from "@lucide/svelte/icons/grip-vertical";
  import SendHorizontalIcon from "@lucide/svelte/icons/send-horizontal";
  import XIcon from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { attachmentThumbUrl, MaybeStaticContent } from "@reintersect/tiptap-svelte";
  import { cn, Queue, Shimmer } from "@reintersect/ui";
  import { FileTypeIcon } from "@reintersect/ui/file-type-icon";
  import { queries } from "@reintersect/zero";
  import { SvelteSet } from "svelte/reactivity";
  import {
    attachmentTypeLabel,
    authorDisplayName,
    pendingAttachmentPreviews,
    toMessageAuthor,
  } from "$lib/components/agents/model";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { createClampOverflow } from "./clampOverflow.svelte";

  interface Props {
    item: QueuedMessageItem;
    showAvatar: boolean;
    pending: boolean;
    turnActive: boolean;
    canSteer: boolean;
    dragLabel: string;
    onRemove: (id: string) => void;
    onSendNow: (id: string) => void;
  }

  const { item, showAvatar, pending, turnActive, canSteer, dragLabel, onRemove, onSendNow }: Props =
    $props();

  const unavailableThumbnails = new SvelteSet<string>();

  const clamp = createClampOverflow();
  let expanded = $state(false);

  const attachmentRows = useZeroQuery(() =>
    item.attachmentIds.length === 0
      ? undefined
      : queries.ai.queuedMessageAttachments({ conversationId: item.conversationId }),
  );
  const attachmentById = $derived(
    new Map((attachmentRows.current ?? []).map((row) => [row.id, row] as const)),
  );
  const previewById = $derived(
    new Map(
      pendingAttachmentPreviews
        .read(item.id)
        .map((preview) => [preview.fileUploadId, preview] as const),
    ),
  );

  const author = $derived(toMessageAuthor(item));
  const sending = $derived(item.status === "Claimed");
  const inert = $derived(pending || sending);
  const isCompact = $derived(item.kind === "Compact");
  const offersSendNow = $derived(isCompact || canSteer || !turnActive);
  const revealOnHover =
    "opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-has-[:focus-visible]:opacity-100";
  const actionClass = cn("size-6 [@media(hover:none)]:opacity-100", revealOnHover);
  const contentId = $derived(`queued-${item.id}-content`);
</script>

<div class={cn("flex gap-2.5 px-2 py-1", expanded ? "items-start" : "items-center")}>
  <span class="relative flex size-4 shrink-0 items-center justify-center">
    <span
      class={cn(
        "flex items-center justify-center transition-opacity",
        !inert &&
          "group-hover:opacity-0 group-focus-visible:opacity-0 group-has-[:focus-visible]:opacity-0",
      )}
    >
      {#if showAvatar && author !== undefined}
        <RowAvatar sizes="16px" memberId={author.memberId} user={author} class="size-4 shrink-0" />
      {:else}
        <Queue.ItemIndicator inProgress={sending} class="mt-0 shrink-0" />
      {/if}
    </span>

    {#if !inert}
      <span
        data-drag-handle
        role="button"
        tabindex="0"
        aria-label={m.agents_queue_reorder({ label: dragLabel })}
        class={cn(
          "text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute -inset-1 flex cursor-grab touch-none items-center justify-center rounded focus-visible:ring-2 focus-visible:outline-none [@media(hover:none)]:opacity-100",
          revealOnHover,
        )}
      >
        <GripVerticalIcon class="size-3.5" />
      </span>
    {/if}
  </span>

  <div
    id={contentId}
    class="min-w-0 grow"
    title={author !== undefined
      ? m.agents_queue_queued_by({ name: authorDisplayName(author) })
      : undefined}
    {@attach clamp.watch(`${item.id}:${item.updatedAt}:${expanded}`)}
  >
    <MaybeStaticContent
      class={cn(
        "text-muted-foreground text-[13px] leading-5 [&_p]:!leading-5",
        expanded ? "line-clamp-none" : "line-clamp-1",
      )}
      type="agentPrompt"
      content={item.content as JSONContent}
      memoKey={`${item.id}:${item.updatedAt}`}
      config={{ compactProse: true }}
    />

    {#if item.attachmentIds.length > 0}
      <div class="mt-1 flex flex-wrap gap-1">
        {#each item.attachmentIds as fileUploadId (fileUploadId)}
          {@const preview = previewById.get(fileUploadId)}
          {@const row = attachmentById.get(fileUploadId)}
          {#if preview !== undefined && preview.previewUrl !== undefined && preview.mimeType.startsWith("image/")}
            <img
              src={preview.previewUrl}
              alt={preview.fileName}
              title={preview.fileName}
              class="border-border/60 size-8 shrink-0 rounded-md border object-cover"
            >
          {:else if row?.mimeType.startsWith("image/") && !unavailableThumbnails.has(fileUploadId)}
            <img
              src={attachmentThumbUrl({ fileUploadId, title: row.fileName })}
              alt={row.fileName}
              title={row.fileName}
              class="border-border/60 size-8 shrink-0 rounded-md border object-cover"
              onerror={() => unavailableThumbnails.add(fileUploadId)}
            >
          {:else if row !== undefined}
            <span
              class="border-border/60 bg-muted/40 text-muted-foreground flex h-8 max-w-40 items-center gap-1 rounded-md border px-1.5 text-[11px]"
              title={`${row.fileName} · ${attachmentTypeLabel(row.fileName, row.mimeType)}`}
            >
              <FileTypeIcon fileName={row.fileName} mimeType={row.mimeType} size={16} />
              <span class="truncate">{row.fileName}</span>
              <span class="shrink-0 opacity-70">
                {attachmentTypeLabel(row.fileName, row.mimeType)}
              </span>
            </span>
          {:else}
            <span
              class="border-border/60 bg-muted/40 text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md border"
              role="img"
              aria-label={m.agents_queue_queued_file()}
            >
              <FileIcon class="size-3.5" />
            </span>
          {/if}
        {/each}
      </div>
    {/if}
  </div>

  {#if sending}
    <span class="flex h-5 shrink-0 items-center">
      <Shimmer class="text-[11px] leading-4">{m.agents_queue_sending()}</Shimmer>
    </span>
  {:else}
    <Queue.ItemActions class="shrink-0">
      {#if clamp.overflowing || expanded}
        <Queue.ItemAction
          aria-label={expanded ? m.agents_queue_collapse_message() : m.agents_queue_expand_message()}
          title={expanded ? m.agents_queue_collapse_message() : m.agents_queue_expand_message()}
          aria-expanded={expanded}
          aria-controls={contentId}
          class={actionClass}
          onclick={() => (expanded = !expanded)}
        >
          <ChevronDownIcon class={cn("size-3.5 transition-transform", expanded && "rotate-180")} />
        </Queue.ItemAction>
      {/if}

      {#if offersSendNow}
        <Queue.ItemAction
          aria-label={m.agents_queue_send_now()}
          title={isCompact && turnActive
            ? m.agents_queue_stop_turn_to_compact()
            : m.agents_queue_send_now()}
          disabled={pending || (isCompact && turnActive)}
          class={actionClass}
          onclick={() => onSendNow(item.id)}
        >
          <SendHorizontalIcon class="size-3.5" />
        </Queue.ItemAction>
      {/if}

      <Queue.ItemAction
        aria-label={m.agents_queue_remove()}
        title={m.agents_queue_remove()}
        disabled={pending}
        class={actionClass}
        onclick={() => onRemove(item.id)}
      >
        <XIcon class="size-3.5" />
      </Queue.ItemAction>
    </Queue.ItemActions>
  {/if}
</div>
