<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { JSONContent } from "@tiptap/core";
  import type { ConversationMessageMeta } from "./eventsToChatMessages";
  import { getUserContent } from "@reintersect/background-jobs/ai";
  import { MaybeStaticContent, setRichContentInteractive } from "@reintersect/tiptap-svelte";
  import { untrack } from "svelte";
  import { getSendRevealDelayMs } from "$lib/components/agents/sendReveal";
  import { useRowInteractive } from "$lib/hooks";
  import { editDrafts, messageEditKey } from "$lib/stores/editDrafts.svelte";
  import EditAgentPromptEditor from "./EditAgentPromptEditor.svelte";
  import UserMessageActions from "./UserMessageActions.svelte";

  interface Props {
    message: AgentUIMessage;
    meta?: ConversationMessageMeta;
    isLastUserMessage?: boolean;
    turnSettled?: boolean;
    onResendEdit: (options: { content: JSONContent; userMessageId: string }) => Promise<boolean>;
  }

  const {
    message,
    meta,
    isLastUserMessage = false,
    turnSettled = false,
    onResendEdit,
  }: Props = $props();

  const revealDelayMs = untrack(() => getSendRevealDelayMs(message.id));

  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);
  setRichContentInteractive(() => interactive.ready);

  const content = $derived(getUserContent(message));
  const editKey = $derived(messageEditKey(message.id));
  const isEditing = $derived(editDrafts.has(editKey));
  const canEdit = $derived(isLastUserMessage && turnSettled && content !== undefined);

  const handleEdit = () => {
    if (!content) return;

    editDrafts.start(editKey, content);
  };
</script>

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
      <MaybeStaticContent
        class="bg-muted text-primary max-w-[85%] rounded-3xl px-5 py-2.5 sm:max-w-[75%]"
        type="agentPrompt"
        {content}
        memoKey={message.id}
        config={{ compactProse: true }}
      />
    {/if}

    <UserMessageActions
      {message}
      {meta}
      {canEdit}
      interactive={interactive.ready}
      onEdit={handleEdit}
    />
  {/if}
</div>
