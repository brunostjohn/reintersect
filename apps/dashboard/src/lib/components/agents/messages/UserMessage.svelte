<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { ConversationListCore } from "$lib/components/agents/conversation";
  import { getUserContent } from "@reintersect/background-jobs/ai";
  import { m } from "@reintersect/copy/messages";
  import { MaybeStaticContent, setRichContentInteractive } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import { EditAgentPromptEditor } from "$lib/components/agents/composer";
  import {
    authorDisplayName,
    type ConversationMessageMeta,
    getSendRevealDelayMs,
    messageAttachmentViews,
    pendingAttachmentPreviews,
  } from "$lib/components/agents/model";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { MEMBER_NAME_LINK_CLASS, MemberHoverCard } from "$lib/components/identity";
  import ChatStatusMarker from "$lib/components/memberStatus/ChatStatusMarker.svelte";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { useRowInteractive } from "$lib/hooks";
  import { editDrafts, messageEditKey } from "$lib/stores/editDrafts.svelte";
  import AgentMessageReactions from "./AgentMessageReactions.svelte";
  import MessageAttachments from "./MessageAttachments.svelte";
  import UserMessageActions from "./UserMessageActions.svelte";

  interface Props {
    core: ConversationListCore;
    message: AgentUIMessage;
    meta?: ConversationMessageMeta;
  }

  const { core, message, meta }: Props = $props();

  const auth = useAuthContext();

  const isLastUserMessage = $derived(message.id === core.turns.lastUserMessageId);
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
  const pendingSend = $derived(core.composerSend.pendingMessage(message.id));
  const hasBubble = $derived((content?.content?.length ?? 0) > 0);
  const attachmentViews = $derived(
    messageAttachmentViews({
      attachments: meta?.attachments ?? [],
      pending: pendingAttachmentPreviews.read(message.id),
    }),
  );
  const editKey = $derived(messageEditKey(message.id));
  const isEditing = $derived(editDrafts.has(editKey));
  const author = $derived(meta?.author ?? selfAuthor);
  const isOwnMessage = $derived(
    meta?.author === undefined || meta.author.memberId === auth.memberId,
  );
  const canEdit = $derived(
    core.capabilities.edit &&
      isLastUserMessage &&
      core.turnRewrite.canRewrite &&
      content !== undefined &&
      isOwnMessage,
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
  class="group flex w-full flex-col items-end gap-1"
  class:animate-message-reveal={revealDelayMs !== undefined}
  class:motion-reduce-reveal-fade={revealDelayMs !== undefined}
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
    {#if hasBubble || attachmentViews.length > 0}
      {#if showAuthor && author !== undefined}
        <span class="text-muted-foreground mr-14 flex max-w-[75%] items-center gap-1 text-[11px]">
          <span class="min-w-0 truncate">
            <MemberHoverCard
              memberId={author.memberId}
              live={interactive.ready}
              class={MEMBER_NAME_LINK_CLASS}
            >
              {authorDisplayName(author)}
            </MemberHoverCard>
          </span>
          <ChatStatusMarker memberId={author.memberId} live={interactive.ready} size="xs" />
        </span>

        <div class="flex w-full flex-row items-start justify-end gap-2">
          <div
            class="flex min-w-0 max-w-[calc(85%-2rem)] flex-col items-end gap-2 sm:max-w-[calc(75%-2rem)]"
          >
            {#if content && hasBubble}
              <MaybeStaticContent
                class="bg-muted text-primary rounded-3xl px-5 py-2.5"
                type="agentPrompt"
                {content}
                memoKey={message.id}
                config={{ compactProse: true }}
              />
            {/if}

            {#if attachmentViews.length > 0}
              <MessageAttachments
                views={attachmentViews}
                align="end"
                class="w-full"
                onsettled={(fileUploadId) =>
                  pendingAttachmentPreviews.settle(message.id, fileUploadId)}
              />
            {/if}
          </div>

          <div class="flex max-h-12 items-center self-stretch">
            <MemberHoverCard
              memberId={author.memberId}
              live={interactive.ready}
              decorative
              class="flex size-6 shrink-0 rounded-full"
            >
              <RowAvatar
                sizes="24px"
                memberId={author.memberId}
                user={author}
                class="size-6 shrink-0"
              />
            </MemberHoverCard>
          </div>
        </div>

        {@render reactions("mr-8 max-w-[60%] justify-end")}
      {:else}
        {#if content && hasBubble}
          <MaybeStaticContent
            class="bg-muted text-primary max-w-[85%] rounded-3xl px-5 py-2.5 sm:max-w-[75%]"
            type="agentPrompt"
            {content}
            memoKey={message.id}
            config={{ compactProse: true }}
          />
        {/if}

        {#if attachmentViews.length > 0}
          <MessageAttachments
            views={attachmentViews}
            align="end"
            class={cn("max-w-[85%] sm:max-w-[75%]", hasBubble && "mt-2")}
            onsettled={(fileUploadId) => pendingAttachmentPreviews.settle(message.id, fileUploadId)}
          />
        {/if}

        {@render reactions("max-w-[60%] justify-end")}
      {/if}
    {/if}

    {#if pendingSend?.status === "failed"}
      <div role="status" class="flex items-center gap-2 text-xs">
        <span class="text-destructive">
          {m.agents_activity_message_send_failed()}
        </span>
        <button
          type="button"
          class="text-primary underline underline-offset-2"
          onclick={() => core.composerSend.retry(message.id)}
        >
          {m.common_actions_retry()}
        </button>
      </div>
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
