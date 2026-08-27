<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import { getUserContent } from "@reintersect/background-jobs/ai";
  import { MaybeStaticContent, setRichContentInteractive } from "@reintersect/tiptap-svelte";
  import { untrack } from "svelte";
  import { EditAgentPromptEditor } from "$lib/components/agents/composer";
  import {
    authorDisplayName,
    type ConversationMessageMeta,
    getSendRevealDelayMs,
  } from "$lib/components/agents/model";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { useRowInteractive } from "$lib/hooks";
  import { editDrafts, messageEditKey } from "$lib/stores/editDrafts.svelte";
  import AgentMessageReactions from "./AgentMessageReactions.svelte";
  import UserMessageActions from "./UserMessageActions.svelte";

  interface Props {
    core: ConversationCore;
    message: AgentUIMessage;
    meta?: ConversationMessageMeta;
  }

  const { core, message, meta }: Props = $props();

  const auth = useAuthContext();

  const isLastUserMessage = $derived(message.id === core.tail.lastUserMessageId);
  const turnSettled = $derived(core.turnSettled);
  const showAuthor = $derived(core.hasMultipleParticipants);
  const selfAuthor = $derived(core.selfAuthor);
  const onResendEdit = $derived(core.turnRewrite.resendEditedMessage);
  const conversationId = $derived(core.conversationId);
  const reactionsEnabled = $derived(core.reactionsEnabled);

  const revealDelayMs = untrack(() => getSendRevealDelayMs(message.id));

  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);
  setRichContentInteractive(() => interactive.ready);

  const content = $derived(getUserContent(message));
  const editKey = $derived(messageEditKey(message.id));
  const isEditing = $derived(editDrafts.has(editKey));
  const author = $derived(meta?.author ?? selfAuthor);
  const isOwnMessage = $derived(
    meta?.author === undefined || meta.author.memberId === auth.memberId,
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
      {core}
      {message}
      {meta}
      {canEdit}
      interactive={interactive.ready}
      onEdit={handleEdit}
      class={showAuthor && author !== undefined ? "mr-8" : undefined}
    />
  {/if}
</div>
