<script lang="ts">
  import type { CustomEmojiRecord, CustomEmojiSource } from "./adapter.ts";
  import { m } from "@reintersect/copy/messages";
  import { customEmojiShortcode } from "@reintersect/tiptap/isomorphic";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { UseClipboard } from "@reintersect/ui/useClipboard";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import { WorkspaceAvatar } from "@reintersect/ui/workspaceAvatar";

  interface CustomEmojiAdder {
    id: string;
    name: string;
    imageUrl?: string;
    imageSrcset?: string;
  }

  interface Props {
    record: CustomEmojiRecord;
    source: CustomEmojiSource;
    addedBy?: CustomEmojiAdder | null;
  }

  const { record, source, addedBy }: Props = $props();

  const clipboard = new UseClipboard({ delay: 1500 });
  const shortcode = $derived(customEmojiShortcode(record.name));
  const removed = $derived(record.deletedAt !== null);
  const added = useTimestamp(() => ({ time: new Date(record.createdAt), live: false }));
  const removedAt = useTimestamp(() => ({ time: new Date(record.deletedAt ?? 0), live: false }));
</script>

<div class="flex select-none flex-col gap-3 p-3">
  <div class="flex min-w-0 items-center gap-3">
    <CustomEmojiImage
      src={record.src}
      srcset={record.srcset}
      sizes="64px"
      name={record.name}
      muted={removed}
      style="--emoji-size: 64px"
      class="shrink-0"
    />
    <div class="flex min-w-0 flex-col items-start gap-1">
      <button
        type="button"
        class="max-w-full truncate rounded-sm font-mono text-sm text-foreground transition-colors hover:text-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        aria-label={m.common_actions_copy_shortcode({ shortcode })}
        onclick={() => void clipboard.copy(shortcode)}
      >
        {clipboard.copied ? m.common_status_copied() : shortcode}
      </button>
      {#if record.meaning !== null}
        <p class="line-clamp-1 max-w-full break-words text-xs text-muted-foreground">
          {record.meaning}
        </p>
      {/if}
      <p class="flex min-w-0 max-w-full items-center gap-1.5 text-xs text-muted-foreground">
        {#if source.kind === "workspace"}
          <WorkspaceAvatar
            id={source.orgId ?? source.name}
            name={source.name}
            src={source.logoSrc}
            srcset={source.logoSrcset}
          />
          <span class="truncate">{source.name}</span>
        {:else}
          <span class="flex size-4 shrink-0 items-center justify-center leading-none"
            >{source.emoji ?? "#"}</span
          >
          <span class="truncate">{source.name}</span>
        {/if}
      </p>
    </div>
  </div>

  {#if addedBy || removed}
    <div class="flex flex-col gap-1 text-xs text-muted-foreground">
      {#if addedBy}
        <p class="flex min-w-0 items-center gap-1.5">
          <span class="shrink-0">{m.common_labels_added_by()}</span>
          <FacehashAvatar
            id={addedBy.id}
            name={addedBy.name}
            imageUrl={addedBy.imageUrl}
            srcset={addedBy.imageSrcset}
            sizes="16px"
            class="size-4 shrink-0"
          />
          <span class="min-w-0 truncate text-foreground/80">{addedBy.name}</span>
          <span class="shrink-0 whitespace-nowrap tabular-nums">{added.time}</span>
        </p>
      {/if}
      {#if removed}
        <p class="whitespace-nowrap">{m.editor_custom_emoji_removed({ time: removedAt.time })}</p>
      {/if}
    </div>
  {/if}
</div>
