<script lang="ts">
  import { useHover } from "$lib/hooks";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { queries } from "@reintersect/backend/zero";
  import { Avatar, DropdownContextMenu, Timestamp } from "@reintersect/ui";
  import { wrapApollo } from "$lib/utils";
  import ReplyActions from "./ReplyActions.svelte";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import type { JSONContent } from "@tiptap/core";
  import ReplyReactionList from "./ReplyReactionList.svelte";
  import ReplyDropdownContents from "./ReplyDropdownContents.svelte";
  import { useCommentReadObserver } from "$lib/hooks";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { MaybeStaticContent } from "@reintersect/ui/tiptap";
  interface Props {
    reply: NonNullable<
      NonNullable<
        QueryResultType<typeof queries.posts.thisPost>
      >["comments"][number]["replies"][number]
    >;
    onReplySelect?: () => void;
    openWriteThread?: boolean;
    teamSlug: string;
    parentComment: NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number];
  }

  const {
    reply,
    onReplySelect = () => {},
    openWriteThread = false,
    teamSlug,
    parentComment,
  }: Props = $props();

  const hover = useHover();
  const commentReadObserver = useCommentReadObserver(() => ({
    subreply: reply,
  }));
  const auth = useAuthContext();
  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
</script>

<DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
  <DropdownContextMenu.Area>
    <div
      bind:this={commentReadObserver.target}
      class="flex flex-col gap-2 pb-4 pt-4"
      class:pb-2={(reply.reactions?.length > 0 && openWriteThread) || reply.reactions?.length === 0}
      class:pb-3={reply.reactions?.length > 0 && !openWriteThread}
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
            <div class="flex flex-row items-center gap-2">
              <p class="mt-[0.1rem] text-sm font-medium">
                {reply.author?.user?.firstName}
                {reply.author?.user?.lastName}
              </p>
              <Timestamp time={reply.createdAt} />
              {#if !commentReadObserver.hasSeenReply && reply.author?.user?.id !== auth.userId}
                <p class="text-xs text-muted-foreground">New</p>
              {/if}
            </div>

            <MaybeStaticContent
              content={reply.content as JSONContent}
              editable={false}
              config={{
                autofocus: false,
              }}
              type="comments"
              class="mb-1 mt-1"
            />

            <ReplyReactionList {reply} class="p-0" />

            <ReplyActions
              {reply}
              hovering={hover.current}
              {dropdownOpen}
              onReplyClick={onReplySelect}
              onEmojiPickerOpenChange={(open) => {
                if (open) {
                  contextMenuOpen = false;
                }
              }}
            />
          </div>
        </div>
      </div>
    </div>
  </DropdownContextMenu.Area>
  <ReplyDropdownContents {reply} isSubReply {onReplySelect} {teamSlug} {parentComment} />
</DropdownContextMenu.Root>
