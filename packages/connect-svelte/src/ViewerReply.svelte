<script lang="ts">
  import type { ViewReply } from "./types";
  import {
    REPLY_IMAGE_COLUMN,
    SUBREPLY_IMAGE_COLUMN,
  } from "@reintersect/tiptap-svelte/imageColumns";
  import { cn } from "@reintersect/ui/utils";
  import ViewerAuthor from "./ViewerAuthor.svelte";
  import ViewerContent from "./ViewerContent.svelte";
  import ViewerReactions from "./ViewerReactions.svelte";
  import ViewerSlackLines from "./ViewerSlackLines.svelte";

  interface Props {
    reply: ViewReply;
    nested?: boolean;
  }

  const { reply, nested = false }: Props = $props();

  const bodyClass = $derived(nested ? "pl-8" : "");
</script>

<article
  class={cn(
    "flex flex-col gap-2 px-4",
    nested ? "pb-3 pt-3 sm:pb-4 sm:pt-4" : "pb-4 pt-4",
  )}
>
  <ViewerAuthor author={reply.author} createdAt={reply.createdAt} editedAt={reply.editedAt} />
  <ViewerContent
    itemId={reply.id}
    content={reply.content}
    fileIds={reply.fileIds}
    memoKey={`connect-view:${reply.id}:${reply.editedAt ?? reply.createdAt}`}
    type="comments"
    imageColumn={nested ? SUBREPLY_IMAGE_COLUMN : REPLY_IMAGE_COLUMN}
    class={cn("mb-1 mt-1 text-base", bodyClass)}
  />
  <ViewerSlackLines itemId={reply.id} class={bodyClass} />
  <ViewerReactions reactions={reply.reactions} class={bodyClass} />
</article>
