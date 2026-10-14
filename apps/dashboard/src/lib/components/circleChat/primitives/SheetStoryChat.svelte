<script lang="ts">
  import type { ChatMessageRow } from "$lib/components/circleChat/types";
  import { cn, Timestamp } from "@reintersect/ui";
  import { untrack } from "svelte";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";
  import ConversationLabelLine from "./ConversationLabelLine.svelte";
  import SwitchTag from "./SwitchTag.svelte";

  interface Props {
    messages: ReadonlyArray<ChatMessageRow>;
    initialFocus?: string | null;
  }

  const { messages, initialFocus = null }: Props = $props();

  const GROUP_WINDOW_MS = 5 * 60_000;

  let focusedId = $state(untrack(() => initialFocus));
  let previewId = $state<string | null>(null);

  const activeId = $derived(focusedId ?? previewId);
  const rows = $derived(
    messages.map((message, index) => {
      const previous = messages[index - 1];
      const conversationId = message.conversation?.conversationId ?? null;
      const startsConversation =
        conversationId !== null &&
        messages.findIndex((row) => row.conversation?.conversationId === conversationId) === index;
      const switched =
        conversationId !== null &&
        !startsConversation &&
        (previous?.conversation?.conversationId ?? null) !== conversationId;
      const grouped =
        previous !== undefined &&
        !startsConversation &&
        previous.author.actorId === message.author.actorId &&
        message.createdAt - previous.createdAt < GROUP_WINDOW_MS;

      return { message, conversationId, startsConversation, switched, grouped };
    }),
  );

  const dimClass = (conversationId: string | null) => {
    if (activeId === null || conversationId === activeId) return "opacity-100";

    return focusedId === null ? "opacity-50" : "opacity-30";
  };

  const toggleFocus = (conversationId: string) => {
    focusedId = focusedId === conversationId ? null : conversationId;
  };

  const preview = (conversationId: string, active: boolean) => {
    previewId = active ? conversationId : null;
  };

  const clearOnEscape = (event: KeyboardEvent) => {
    if (event.key === "Escape") focusedId = null;
  };
</script>

<svelte:window onkeydown={clearOnEscape} />

<div class="flex flex-col pb-3" data-sheet-chat="">
  {#each rows as row (row.message.messageId)}
    {@const conversation = row.message.conversation}
    {@const fade = cn("transition-opacity duration-200 motion-reduce:transition-none", dimClass(row.conversationId))}

    {#if row.startsConversation && conversation}
      <ConversationLabelLine
        label={conversation}
        focused={focusedId === conversation.conversationId}
        class={fade}
        onopen={(event) => {
          event.preventDefault();
          toggleFocus(conversation.conversationId);
        }}
      />
    {/if}

    <div class={cn("flex gap-3 px-4", row.grouped ? "pt-0.5" : "pt-2", fade)}>
      <div class="w-8 shrink-0">
        {#if !row.grouped}
          <ActorAvatar identity={row.message.author.identity} sizes="32px" class="size-8" />
        {/if}
      </div>

      <div class="min-w-0 flex-1">
        {#if !row.grouped}
          <div class="flex min-w-0 items-center gap-2">
            <p class="truncate text-sm font-semibold leading-5">{row.message.author.name}</p>
            <Timestamp
              size="xs"
              time={row.message.createdAt}
              variant="timeOfDay"
              live={false}
              class="shrink-0"
            />

            {#if row.switched && conversation}
              <SwitchTag
                label={conversation}
                class="ml-auto"
                pressed={focusedId === conversation.conversationId}
                onselect={() => toggleFocus(conversation.conversationId)}
                onpreview={(active) => preview(conversation.conversationId, active)}
              />
            {/if}
          </div>
        {/if}

        <div class="flex min-w-0 items-start gap-2">
          <p class="min-w-0 flex-1 break-words text-sm leading-6">{row.message.plainText}</p>

          {#if row.grouped && row.switched && conversation}
            <SwitchTag
              label={conversation}
              class="mt-0.5"
              pressed={focusedId === conversation.conversationId}
              onselect={() => toggleFocus(conversation.conversationId)}
              onpreview={(active) => preview(conversation.conversationId, active)}
            />
          {/if}
        </div>
      </div>
    </div>
  {/each}
</div>
