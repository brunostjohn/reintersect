<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { JSONContent } from "@tiptap/core";
  import type { ConversationMessageMeta, MessageAuthor } from "./eventsToChatMessages";
  import { getUserContent } from "@reintersect/background-jobs/ai";
  import { MaybeStaticContent, setRichContentInteractive } from "@reintersect/tiptap-svelte";
  import { untrack } from "svelte";
  import { getSendRevealDelayMs } from "$lib/components/agents/sendReveal";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { useRowInteractive } from "$lib/hooks";
  import { editDrafts, messageEditKey } from "$lib/stores/editDrafts.svelte";
  import AgentMessageReactions from "./AgentMessageReactions.svelte";
  import EditAgentPromptEditor from "./EditAgentPromptEditor.svelte";
  import { authorDisplayName } from "./eventsToChatMessages";
  import UserMessageActions from "./UserMessageActions.svelte";

  interface Props {
    message: AgentUIMessage;
    meta?: ConversationMessageMeta;
    isLastUserMessage?: boolean;
    turnSettled?: boolean;
    showAuthor?: boolean;
    selfAuthor?: MessageAuthor;
    myMemberId?: string;
    onResendEdit: (options: { content: JSONContent; userMessageId: string }) => Promise<boolean>;
    conversationId?: string;
    reactionsEnabled?: boolean;
  }

  const {
    message,
    meta,
    isLastUserMessage = false,
    turnSettled = false,
    showAuthor = false,
    selfAuthor,
    myMemberId,
    onResendEdit,
    conversationId,
    reactionsEnabled = false,
  }: Props = $props();

  const revealDelayMs = untrack(() => getSendRevealDelayMs(message.id));

  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);
  setRichContentInteractive(() => interactive.ready);

  const content = $derived(getUserContent(message));
  const editKey = $derived(messageEditKey(message.id));
  const isEditing = $derived(editDrafts.has(editKey));
  const author = $derived(meta?.author ?? selfAuthor);
  const isOwnMessage = $derived(
    meta?.author === undefined || myMemberId === undefined || meta.author.memberId === myMemberId,
  );
  const canEdit = $derived(
    isLastUserMessage && turnSettled && content !== undefined && isOwnMessage,
  );

  const handleEdit = () => {
    if (!content) return;

    editDrafts.start(editKey, content);
  };
</script>

{#snippet reactions(rowClass: string)}
  {#if conversationId !== undefined && meta !== undefined}
    <AgentMessageReactions
      reactions={meta.reactions}
      messageId={message.id}
      {conversationId}
      enabled={reactionsEnabled}
      live={interactive.ready}
      class={rowClass}
    />
  {/if}
{/snippet}

<div
  class="group flex w-full flex-col items-end gap-1 motion-reduce:animate-none"
  class:animate-message-reveal={revealDelayMs !== undefined}
  style:animation-delay={revealDelayMs === undefined ? undefined : `${revealDelayMs}ms`}
  bind:this={rowElement}
>
  {#if isEditing}
    <EditAgentPromptEditor
      class="max-w-[85%] sm:max-w-[75%]"
      {editKey}
      userMessageId={message.id}
      {onResendEdit}
    />
  {:else}
    {#if content}
      {#if showAuthor && author !== undefined}
        <span class="text-muted-foreground mr-14 max-w-[75%] truncate text-[11px]">
          {authorDisplayName(author)}
        </span>

        <div class="flex w-full flex-row items-start justify-end gap-2">
          <MaybeStaticContent
            class="bg-muted text-primary max-w-[calc(85%-2rem)] rounded-3xl px-5 py-2.5 sm:max-w-[calc(75%-2rem)]"
            type="agentPrompt"
            {content}
            memoKey={message.id}
            config={{ compactProse: true }}
          />

          <div class="flex max-h-12 items-center self-stretch">
            <RowAvatar memberId={author.memberId} user={author} class="size-6 shrink-0" />
          </div>
        </div>

        {@render reactions("mr-8 max-w-[60%] justify-end")}
      {:else}
        <MaybeStaticContent
          class="bg-muted text-primary max-w-[85%] rounded-3xl px-5 py-2.5 sm:max-w-[75%]"
          type="agentPrompt"
          {content}
          memoKey={message.id}
          config={{ compactProse: true }}
        />

        {@render reactions("max-w-[60%] justify-end")}
      {/if}
    {/if}

    <UserMessageActions
      {message}
      {meta}
      {canEdit}
      interactive={interactive.ready}
      onEdit={handleEdit}
      {conversationId}
      {reactionsEnabled}
      class={showAuthor && author !== undefined ? "mr-8" : undefined}
    />
  {/if}
</div>
