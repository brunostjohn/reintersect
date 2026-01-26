<script lang="ts">
  import { tick } from "svelte";
  import type { JSONContent } from "@tiptap/core";

  import { Separator } from "@reintersect/ui";
  import { Avatar, DropdownContextMenu } from "@reintersect/ui";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import type { QueryResultType } from "@rocicorp/zero";
  import { queries } from "@reintersect/backend/zeroSchema";

  import { wrapApollo } from "$lib/utils";
  import { useHover, useTimestamp } from "$lib/hooks";

  import ReplyReactionList from "./ReplyReactionList.svelte";
  import ReplyActions from "./ReplyActions.svelte";
  import CreateNewThreadReply from "./CreateNewThreadReply.svelte";
  import Subreplies from "./Subreplies.svelte";
  import ReplyDropdownContents from "./ReplyDropdownContents.svelte";

  interface Props {
    reply: NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number];
    teamSlug: string;
  }

  const { reply, teamSlug }: Props = $props();

  const hover = useHover();

  let openWriteThread = $state(false);
  let replyEditorRef: CreateNewThreadReply | null = $state.raw(null);
  const timestamp = useTimestamp(() => ({
    time: new Date(reply.createdAt),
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
  class="bg-muted/50 flex flex-col rounded-lg border border-red-500"
  class:pb-3={reply.replies?.length === 0 && !openWriteThread}
  id={`reply-${reply.id}`}
>
  <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
    <DropdownContextMenu.Area class="pb-2 pt-4">
      <div class="relative flex flex-col gap-2" {@attach hover.attachment}>
        <div class="relative flex items-center gap-1.5 px-4" bind:this={timestamp.element}>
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

          <p class="text-muted-foreground pl-2 text-sm">{timestamp.time}</p>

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
        <Tiptap
          json={reply.content as JSONContent}
          editable={false}
          autofocus={false}
          type="comments"
          class="mb-2 mt-1 px-4"
        />
        <ReplyReactionList {reply} class="mb-2" />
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
