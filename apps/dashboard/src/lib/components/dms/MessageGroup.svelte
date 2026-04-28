<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { JSONContent } from "@tiptap/core";
  import { Timestamp, Tooltip } from "@reintersect/ui";
  import { MaybeStaticContent } from "@reintersect/ui/tiptap";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import DeleteMessageDialog from "$lib/components/dms/DeleteMessageDialog.svelte";
  import EditMessageEditor from "$lib/components/dms/EditMessageEditor.svelte";
  import MessageGroupActions from "$lib/components/dms/MessageGroupActions.svelte";
  import MessageReactionList from "$lib/components/dms/MessageReactionList.svelte";
  import NewMessageIndicator from "$lib/components/dms/NewMessageIndicator.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { editDrafts, messageEditKey } from "$lib/stores/editDrafts.svelte";

  interface Props {
    prevMessage: QueryResultType<typeof queries.people.oneSingularMessage> | null;
    nextMessage: QueryResultType<typeof queries.people.oneSingularMessage> | null;
    isFirstMessage: boolean;
    isLastMessage: boolean;
    message: NonNullable<QueryResultType<typeof queries.people.oneSingularMessage>>;
    createReaction: (messageId: string, reaction: string) => void;
    removeReaction: (messageId: string, reaction: string) => void;
    isFirstNewMessage: boolean;
  }

  const {
    prevMessage,
    nextMessage,
    isFirstMessage,
    isLastMessage,
    message,
    createReaction,
    removeReaction,
    isFirstNewMessage,
  }: Props = $props();

  const auth = useAuthContext();

  const previousNotSameUser = $derived(message.fromMemberId !== prevMessage?.fromMemberId);
  const previousTimeDiff = $derived((prevMessage?.createdAt ?? 0) - message.createdAt);
  const isFullMessage = $derived(isLastMessage || previousNotSameUser || previousTimeDiff > 10_000);

  const nextNotSameUser = $derived(message.fromMemberId !== nextMessage?.fromMemberId);
  const nextTimeDiff = $derived(message.createdAt - (nextMessage?.createdAt ?? 0));
  const isNextFullMessage = $derived(
    nextMessage ? nextNotSameUser || nextTimeDiff > 10_000 : false,
  );

  const isOwnMessage = $derived(message.fromMemberId === auth.memberId);
  const editKey = $derived(messageEditKey(message?.id));
  const isEditing = $derived(editDrafts.has(editKey));

  let mouseInActions = $state(false);
  let mouseInContent = $state(false);
  let emojiPickerOpen = $state(false);
  const showActions = $derived((mouseInActions || mouseInContent || emojiPickerOpen) && !isEditing);

  let deleteDialogOpen = $state(false);

  $effect(() => {
    if (isEditing) {
      mouseInActions = false;
      emojiPickerOpen = false;
    }
  });

  const handleEdit = () => {
    editDrafts.start(editKey, message.content as JSONContent);
  };

  const handleDelete = () => {
    deleteDialogOpen = true;
  };
</script>

{#snippet messageContent()}
  {#if isEditing}
    <EditMessageEditor messageId={message?.id} {editKey} />
  {:else}
    <MaybeStaticContent
      content={message?.content as JSONContent}
      type="messages"
      editable={false}
      config={{ smallerHeadings: true }}
    />
  {/if}
  {#if message?.reactions?.length > 0}
    <MessageReactionList
      reactions={message?.reactions}
      {createReaction}
      {removeReaction}
      messageId={message?.id}
    />
  {/if}
{/snippet}

<div
  class="flex max-w-full flex-col overflow-x-clip"
  class:pt-20={isLastMessage}
  class:pb-40={isFirstMessage}
>
  {#if isFirstNewMessage}
    <NewMessageIndicator />
  {/if}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="relative flex max-w-full gap-2 overflow-x-clip bg-opacity-30 px-4 transition-colors"
    class:bg-muted={showActions}
    class:pt-2={isFullMessage}
    class:pb-2={isNextFullMessage}
    onmouseenter={() => { mouseInContent = true; }}
    onmouseleave={() => { mouseInContent = false; }}
  >
    {#if showActions}
      <div
        class="absolute right-2 top-0 z-10 -translate-y-1/2 rounded-md border bg-popover p-1 shadow-sm"
        onmouseenter={() => { mouseInActions = true; }}
        onmouseleave={() => { mouseInActions = false; }}
      >
        <MessageGroupActions
          messageId={message?.id}
          bind:open={emojiPickerOpen}
          {createReaction}
          {isOwnMessage}
          onEdit={handleEdit}
          onDelete={handleDelete}
        />
      </div>
    {/if}
    {#if isFullMessage}
      <AvatarWrapper memberId={message?.fromMemberId} />
      <div class="max-w-full overflow-x-clip">
        <div class="mb-2 flex items-center gap-2">
          <p class="font-semibold leading-none">
            {message?.fromMember?.user?.firstName}
            {message?.fromMember?.user?.lastName}
          </p>
          <Tooltip.Provider>
            <div class="flex items-center gap-1">
              <Timestamp size="xs" time={message?.createdAt} />
              {#if message?.editedAt}
                <Tooltip.Root delayDuration={500}>
                  <Tooltip.Trigger>
                    {#snippet child({ props: triggerProps })}
                      <span class="text-xs text-muted-foreground" {...triggerProps}>(edited)</span>
                    {/snippet}
                  </Tooltip.Trigger>
                  <Tooltip.Content>
                    Edited at
                    {new Date(message.editedAt).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}
                  </Tooltip.Content>
                </Tooltip.Root>
              {/if}
            </div>
          </Tooltip.Provider>
        </div>
        <div class="overflow-wrap-anywhere pr-2 break-words">{@render messageContent()}</div>
      </div>
    {:else}
      <div class="max-w-full min-w-0 overflow-x-clip pl-12">
        <div class="overflow-wrap-anywhere max-w-none break-words">{@render messageContent()}</div>
      </div>
    {/if}
  </div>
</div>

<DeleteMessageDialog messageId={message?.id} bind:open={deleteDialogOpen} />
