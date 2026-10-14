<script lang="ts">
  import type { ViewAuthor, ViewerChatReplyView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import ViewerChatAvatar from "./ViewerChatAvatar.svelte";
  import { useViewerChatJump } from "./viewerChatJump";

  interface Props {
    target: ViewerChatReplyView;
    class?: string;
  }

  const { target, class: className }: Props = $props();

  const TARGET_CLASS = "flex min-w-0 items-center gap-1.5 rounded-sm";

  const NAME_CLASS = "truncate font-medium text-foreground/80";

  const chat = useViewerChatJump();

  const snippet = $derived.by(() => {
    if (target.kind !== "message") return "";
    if (target.snippet.trim() !== "") return target.snippet;
    if (target.attachmentCount === 0) return "";

    return m.connect_viewer_chat_reply_attachments({ count: target.attachmentCount });
  });

  const follow = (event: MouseEvent, messageId: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    if (chat?.jump(messageId)) event.preventDefault();
  };

  const jumpLabel = (name: string) =>
    snippet === ""
      ? m.connect_viewer_chat_reply_jump_name({ name })
      : m.connect_viewer_chat_reply_jump({ name, snippet });
</script>

{#snippet face(author: ViewAuthor)}
  <ViewerChatAvatar {author} sizes="16px" class="size-4 shrink-0" />
{/snippet}

{#snippet original(author: ViewAuthor)}
  {@render face(author)}
  {#if snippet === ""}
    <span class={cn(NAME_CLASS, "min-w-0")}>{author.name}</span>
  {:else}
    <span class={cn(NAME_CLASS, "max-w-[45cqw] shrink-0")}>{author.name}</span>
    <span class="min-w-0 truncate">{snippet}</span>
  {/if}
{/snippet}

<div
  class={cn(
    "@container relative mb-1 flex h-4 min-w-0 items-center pl-11 text-xs leading-4 text-muted-foreground",
    className,
  )}
  data-testid="connect-viewer-chat-reply-line"
  data-reply={target.kind}
>
  <span
    aria-hidden="true"
    class="absolute left-4 top-2 h-3 w-6 rounded-tl-md border-l-[1.5px] border-t-[1.5px] border-muted-foreground/40"
  ></span>

  {#if target.kind === "unavailable"}
    <span class="min-w-0 truncate">{m.connect_viewer_chat_reply_unavailable()}</span>
  {:else if target.kind === "offPage"}
    <span class={TARGET_CLASS}>
      <span class="shrink-0">{m.connect_viewer_chat_reply_off_page_prefix()}</span>
      {@render face(target.author)}
      <span class={cn(NAME_CLASS, "min-w-0")}>{target.author.name}</span>
    </span>
  {:else if target.href === null}
    <span class={TARGET_CLASS}>{@render original(target.author)}</span>
  {:else}
    <a
      href={target.href}
      class={cn(
        TARGET_CLASS,
        "transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )}
      aria-label={jumpLabel(target.author.name)}
      onclick={(event) => follow(event, target.messageId)}
    >
      {@render original(target.author)}
    </a>
  {/if}
</div>
