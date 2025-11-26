<script lang="ts">
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import type { JSONContent } from "@tiptap/core";
  import { Avatar } from "@reintersect/ui";
  import { wrapApollo } from "$lib/utils";
  import ReplyReactionList from "./ReplyReactionList.svelte";
  import { useHover } from "$lib/hooks";
  import ReplyActions from "./ReplyActions.svelte";

  interface Props {
    reply: NonNullable<ThisPostResult>["comments"][number];
  }

  const { reply }: Props = $props();

  const hover = useHover();
</script>

<div class="bg-muted/50 flex flex-col gap-2 rounded-lg border p-3" {@attach hover.attachment}>
  <div class="relative flex items-center gap-1.5">
    <Avatar.Root class="size-5">
      <Avatar.Image src={wrapApollo(reply.author?.user?.image)} />
      <Avatar.Fallback class="text-[0.5rem]">
        {reply.author?.user?.firstName?.[0]}{reply.author?.user?.lastName?.[0]}
      </Avatar.Fallback>
    </Avatar.Root>
    <p class="text-sm font-medium">
      {reply.author?.user?.firstName}
      {reply.author?.user?.lastName}
    </p>

    <ReplyActions {reply} hovering={hover.current} />
  </div>
  <Tiptap json={reply.content as JSONContent} editable={false} autofocus={false} type="comments" />

  <ReplyReactionList {reply} />
</div>
