<script lang="ts">
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { Tiptap } from "@reintersect/ui/tiptap";

  import UserAvatar from "$lib/components/ui/UserAvatar.svelte";
  import CreateNewThreadReplyActions from "./CreateNewThreadReplyActions.svelte";

  interface Props {
    reply: NonNullable<ThisPostResult>["comments"][number];
  }

  const { reply }: Props = $props();
</script>

<div class="flex items-center gap-2 overflow-x-hidden px-4 [flex:initial]">
  <UserAvatar class="mb-auto size-6" placeholderClass="text-[0.6rem]" />
  <div
    class="flex w-[calc(100%-2rem)] items-end justify-end gap-2 [-webkit-box-pack:end] [flex-flow:wrap]"
  >
    <Tiptap
      type="comments"
      class="w-full min-w-0 flex-1 [flex-basis:max-content]"
      fuckYourPadding
      placeholder="Leave a reply..."
    />
    <CreateNewThreadReplyActions {reply} />
  </div>
</div>
