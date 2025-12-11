<script lang="ts">
  import { useHover } from "$lib/hooks";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { Avatar, DropdownContextMenu } from "@reintersect/ui";
  import { wrapApollo } from "$lib/utils";
  import ReplyActions from "./ReplyActions.svelte";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import type { JSONContent } from "@tiptap/core";
  import ReplyReactionList from "./ReplyReactionList.svelte";
  import ReplyDropdownContents from "./ReplyDropdownContents.svelte";

  interface Props {
    reply: NonNullable<NonNullable<ThisPostResult>["comments"][number]["replies"][number]>;
    onReplySelect?: () => void;
  }

  const { reply, onReplySelect = () => {} }: Props = $props();

  const hover = useHover();

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
</script>

<DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
  <DropdownContextMenu.Area>
    <div
      class="flex flex-col gap-2 pb-2 pt-2"
      id={`reply-${reply.repliesToId}-subreply-${reply.id}`}
    >
      <div class="relative flex flex-col gap-2" {@attach hover.attachment}>
        <div class="relative flex items-center gap-1.5 px-4">
          <Avatar.Root class="mb-auto size-6">
            <Avatar.Image src={wrapApollo(reply.author?.user?.image)} />
            <Avatar.Fallback class="text-[0.6rem]">
              {reply.author?.user?.firstName?.[0]}{reply.author?.user?.lastName?.[0]}
            </Avatar.Fallback>
          </Avatar.Root>
          <div class="flex flex-col gap-2">
            <p class="text-sm font-medium">
              {reply.author?.user?.firstName}
              {reply.author?.user?.lastName}
            </p>

            <Tiptap
              json={reply.content as JSONContent}
              editable={false}
              autofocus={false}
              type="comments"
              class="mb-2 mt-1"
            />
            <ReplyReactionList {reply} class="mb-1 p-0" />
          </div>

          <ReplyActions
            {reply}
            hovering={hover.current}
            {dropdownOpen}
            onEmojiPickerOpenChange={(open) => {
              if (open) {
                contextMenuOpen = false;
              }
            }}
          />
        </div>
      </div>
    </div>
  </DropdownContextMenu.Area>
  <ReplyDropdownContents {reply} isSubReply {onReplySelect} />
</DropdownContextMenu.Root>
