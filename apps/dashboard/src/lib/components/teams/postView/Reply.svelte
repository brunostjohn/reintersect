<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { JSONContent } from "@tiptap/core";
  import { Separator, Timestamp } from "@reintersect/ui";
  import { Avatar, DropdownContextMenu } from "@reintersect/ui";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { queries } from "@reintersect/backend/zero";
  import { wrapApollo } from "$lib/utils";
  import { useHover, useCommentReadObserver } from "$lib/hooks";
  import ReplyReactionList from "./ReplyReactionList.svelte";
  import ReplyActions from "./ReplyActions.svelte";
  import CreateNewThreadReply from "./CreateNewThreadReply.svelte";
  import Subreplies from "./Subreplies.svelte";
  import ReplyDropdownContents from "./ReplyDropdownContents.svelte";
  import { MaybeStaticContent } from "@reintersect/ui/tiptap";
  import ReplySubscriptionIndicator from "./ReplySubscriptionIndicator.svelte";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useIntersectionObserver } from "runed";

  interface Props {
    reply: NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number];
    teamSlug: string;
  }

  const { reply, teamSlug }: Props = $props();

  onMount(() => {
    console.log("reply", reply.id);
  });

  const hover = useHover();
  const auth = useAuthContext();
  let openWriteThread = $state(false);
  let replyEditorRef: CreateNewThreadReply | null = $state.raw(null);

  const containerRef = $state<HTMLDivElement | undefined>(undefined);

  const commentReadObserver = useCommentReadObserver(() => ({
    reply,
  }));

  const handleReplyClick = async () => {
    if (!openWriteThread) {
      openWriteThread = true;

      // doing this because the editor needs a moment for its state updates
      await tick();
      await tick();
      await tick();
      await tick();
    }

    replyEditorRef?.focusEditor();
  };

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
</script>

<div
  class="my-3 flex max-w-screen-xl flex-col rounded-lg border bg-muted/50"
  id={`reply-${reply.id}`}
  bind:this={commentReadObserver.target}
>
  <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
    <DropdownContextMenu.Area class="pb-4 pt-4">
      <div class="relative flex flex-col gap-2" {@attach hover.attachment}>
        <div class="relative flex items-center gap-1.5 px-4">
          <Avatar.Root class="size-6">
            <Avatar.Image src={wrapApollo(reply.author?.user?.image)} />
            <Avatar.Fallback class="text-[0.6rem]">
              {reply.author?.user?.firstName?.[0]}{reply.author?.user?.lastName?.[0]}
            </Avatar.Fallback>
          </Avatar.Root>
          <p class="text-sm font-medium">
            {reply.author?.user?.firstName}
            {reply.author?.user?.lastName}
          </p>
          <Timestamp time={reply.createdAt} />
          <ReplySubscriptionIndicator commentId={reply.id} />
          {#if !commentReadObserver.hasSeenReply && reply.author?.user?.id !== auth.userId}
            <p class="text-xs text-muted-foreground">New</p>
          {/if}
          <ReplyActions
            {reply}
            hovering={hover.current}
            onReplyClick={handleReplyClick}
            {dropdownOpen}
            onEmojiPickerOpenChange={(open) => {
              if (open) {
                contextMenuOpen = false;
              }
            }}
          />
        </div>

        <MaybeStaticContent
          content={reply.content as JSONContent}
          editable={false}
          config={{
            autofocus: false,
          }}
          type="comments"
          class="mb-1 mt-1 px-4"
        />
        <ReplyReactionList {reply} />
      </div>
    </DropdownContextMenu.Area>
    <ReplyDropdownContents {reply} onReplySelect={handleReplyClick} {teamSlug} />
  </DropdownContextMenu.Root>

  {#if reply.replies?.length > 0}
    <Subreplies
      replies={reply.replies}
      handleReplySelect={handleReplyClick}
      {openWriteThread}
      {teamSlug}
      parentComment={reply}
    />
  {/if}

  {#if openWriteThread}
    <Separator />

    <CreateNewThreadReply class="pt-2" {reply} bind:this={replyEditorRef} />
  {/if}
</div>
