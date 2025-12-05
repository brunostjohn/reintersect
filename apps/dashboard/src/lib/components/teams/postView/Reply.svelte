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

  interface Props {
    reply: NonNullable<ThisPostResult>["comments"][number];
  }

  const { reply }: Props = $props();

  const hover = useHover();

  let openWriteThread = $state(false);
</script>

<div class="bg-muted/50 flex flex-col gap-4 rounded-lg border py-4">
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

      <ReplyActions
        {reply}
        hovering={hover.current}
        onReplyClick={() => (openWriteThread = true)}
      />
    </div>
    <Tiptap
      json={reply.content as JSONContent}
      editable={false}
      autofocus={false}
      type="comments"
      class="px-4"
    />
  </div>

  <ReplyReactionList {reply} />

  {#if openWriteThread}
    <Separator />

    <CreateNewThreadReply {reply} />
  {/if}
</div>
