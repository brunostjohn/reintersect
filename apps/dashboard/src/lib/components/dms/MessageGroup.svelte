<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { ImageColumn } from "@reintersect/tiptap-svelte";
  import type { queries } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import {
    contentToClipboardPayload,
    getRichContentActionRegistry,
    MaybeStaticContent,
    READ_ONLY_COMPACT_CONFIG,
  } from "@reintersect/tiptap-svelte";
  import { DropdownContextMenu, Timestamp } from "@reintersect/ui";
  import { DM_CONTINUATION_IMAGE_COLUMN, DM_IMAGE_COLUMN } from "$lib/attachments/imageSources";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import DeleteMessageDialog from "$lib/components/dms/DeleteMessageDialog.svelte";
  import EditMessageEditor from "$lib/components/dms/EditMessageEditor.svelte";
  import MessageDropdownContents from "$lib/components/dms/MessageDropdownContents.svelte";
  import MessageGroupActions from "$lib/components/dms/MessageGroupActions.svelte";
  import MessageReactionList from "$lib/components/dms/MessageReactionList.svelte";
  import { messagesShareGroup } from "$lib/components/dms/messageGrouping";
  import NewMessageIndicator from "$lib/components/dms/NewMessageIndicator.svelte";
  import { IdentityName } from "$lib/components/identity";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import EditedTimestamp from "$lib/components/ui/EditedTimestamp.svelte";
  import { useRowInteractive } from "$lib/hooks";
  import { shouldOpenMessageContextMenu } from "$lib/richContentContextMenu";
  import { editDrafts, messageEditKey } from "$lib/stores/editDrafts.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    olderMessage: QueryResultType<typeof queries.people.oneSingularMessage> | null | undefined;
    newerMessage: QueryResultType<typeof queries.people.oneSingularMessage> | null | undefined;
    message: NonNullable<QueryResultType<typeof queries.people.oneSingularMessage>>;
    createReaction: (messageId: string, reaction: string) => void;
    removeReaction: (messageId: string, reaction: string) => void;
    isFirstNewMessage: boolean;
    isListStart?: boolean;
  }

  const {
    olderMessage,
    newerMessage,
    message,
    createReaction,
    removeReaction,
    isFirstNewMessage,
    isListStart = false,
  }: Props = $props();

  const auth = useAuthContext();

  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);

  let contextMenuOpen = $state(false);

  const isFullMessage = $derived(
    olderMessage === null
      ? false
      : !(
          olderMessage &&
          messagesShareGroup({ earlierMessage: olderMessage, laterMessage: message })
        ),
  );
  const isNextFullMessage = $derived(
    newerMessage
      ? !messagesShareGroup({ earlierMessage: message, laterMessage: newerMessage })
      : false,
  );

  const isOwnMessage = $derived(message.fromMemberId === auth.memberId);
  const personId = $derived(isOwnMessage ? message.toMemberId : message.fromMemberId);
  const editKey = $derived(messageEditKey(message?.id));
  const isEditing = $derived(editDrafts.has(editKey));
  const richContentActions = getRichContentActionRegistry();

  const shouldOpenContextMenu = (event: MouseEvent) =>
    shouldOpenMessageContextMenu(event, {
      hasEntityActions:
        isOwnMessage ||
        contentToClipboardPayload(message.content as JSONContent, "messages").text.trim().length >
          0,
      richContentActions,
    });

  let mouseInActions = $state(false);
  let mouseInContent = $state(false);
  let emojiPickerOpen = $state(false);
  const showActions = $derived(
    interactive.ready && (mouseInActions || mouseInContent || emojiPickerOpen) && !isEditing,
  );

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

{#snippet messageContent(imageColumn: ImageColumn)}
  {#if isEditing}
    <EditMessageEditor messageId={message?.id} {editKey} />
  {:else}
    <MaybeStaticContent
      content={message?.content as JSONContent}
      memoKey={`${message?.id}:${message?.updatedAt}`}
      type="messages"
      config={READ_ONLY_COMPACT_CONFIG}
      {imageColumn}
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

{#snippet messageRow()}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="relative flex max-w-full gap-2 overflow-x-clip bg-opacity-30 px-4 transition-colors"
    data-permalink-ring=""
    class:bg-muted={showActions}
    class:pt-2={isFullMessage}
    class:pb-2={isNextFullMessage}
    onmouseenter={() => {
          mouseInContent = true;
        }}
    onmouseleave={() => {
          mouseInContent = false;
        }}
  >
    <div
      class="absolute right-2 top-0 z-10 -translate-y-1/2 rounded-md border bg-popover p-1 shadow-sm"
      class:invisible={!showActions}
      onmouseenter={() => {
            mouseInActions = true;
          }}
      onmouseleave={() => {
            mouseInActions = false;
          }}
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
    {#if isFullMessage}
      <AvatarWrapper
        sizes="40px"
        memberId={message?.fromMemberId}
        user={message.fromMember?.user ?? null}
      />
      <div class="min-w-0 flex-1 overflow-x-clip">
        <div class="mb-2 flex items-center gap-2">
          <p class="font-semibold leading-none">
            <IdentityName name={userDisplayName(message.fromMember?.user, "") || undefined} />
          </p>
          <div class="flex items-center gap-1">
            <Timestamp size="xs" time={message?.createdAt} live={interactive.ready} />
            {#if message?.editedAt}
              <EditedTimestamp editedAt={message.editedAt} live={interactive.ready} />
            {/if}
          </div>
        </div>
        <div class="overflow-wrap-anywhere pr-2 break-words">
          {@render messageContent(DM_IMAGE_COLUMN)}
        </div>
      </div>
    {:else}
      <div class="max-w-full min-w-0 flex-1 overflow-x-clip pl-12">
        <div class="overflow-wrap-anywhere max-w-none break-words">
          {@render messageContent(DM_CONTINUATION_IMAGE_COLUMN)}
        </div>
      </div>
    {/if}
  </div>
{/snippet}

<div
  class="flex max-w-full flex-col overflow-x-clip"
  class:pt-20={isListStart}
  class:pb-2={newerMessage === undefined}
  bind:this={rowElement}
  {...testIdProps("messageGroup")}
>
  {#if isFirstNewMessage}
    <NewMessageIndicator />
  {/if}
  <DropdownContextMenu.ContextRoot bind:open={contextMenuOpen}>
    <DropdownContextMenu.Area
      disabled={isEditing || !interactive.ready}
      shouldOpen={shouldOpenContextMenu}
      class="contents"
    >
      {@render messageRow()}
    </DropdownContextMenu.Area>
    {#if contextMenuOpen}
      <MessageDropdownContents
        content={message.content as JSONContent}
        messageId={message.id}
        {personId}
        {isOwnMessage}
        onEdit={handleEdit}
        onDelete={handleDelete}
      />
    {/if}
  </DropdownContextMenu.ContextRoot>
</div>

{#if deleteDialogOpen}
  <DeleteMessageDialog messageId={message?.id} bind:open={deleteDialogOpen} />
{/if}
