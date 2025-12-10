<script lang="ts">
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import type { JSONContent } from "@tiptap/core";
  import { Avatar } from "@reintersect/ui";
  import { wrapApollo } from "$lib/utils";
  import ReplyReactionList from "./ReplyReactionList.svelte";
  import { useHover } from "$lib/hooks";
  import ReplyActions from "./ReplyActions.svelte";
  import { Separator } from "@reintersect/ui";
  import CreateNewThreadReply from "./CreateNewThreadReply.svelte";
  import Subreplies from "./Subreplies.svelte";
  import { tick } from "svelte";

  interface Props {
    reply: NonNullable<ThisPostResult>["comments"][number];
  }

  const { reply }: Props = $props();

  const hover = useHover();

  let openWriteThread = $state(false);
  let replyEditorRef: CreateNewThreadReply | null = $state.raw(null);

  const handleReplyClick = async () => {
    if (!openWriteThread) {
      openWriteThread = true;

      // doing this because the editor needs a moment for its state updates
      await tick();
      await tick();
    }

    replyEditorRef?.focusEditor();
  };
</script>

<div
  class="bg-muted/50 flex flex-col gap-2 rounded-lg border pt-4"
  class:pb-3={reply.replies?.length === 0 && !openWriteThread}
  id={`reply-${reply.id}`}
>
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

      <ReplyActions {reply} hovering={hover.current} onReplyClick={handleReplyClick} />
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

  {#if reply.replies?.length > 0}
    <Subreplies replies={reply.replies} />
  {/if}

  {#if openWriteThread}
    <Separator />

    <CreateNewThreadReply {reply} bind:this={replyEditorRef} />
  {/if}
</div>
