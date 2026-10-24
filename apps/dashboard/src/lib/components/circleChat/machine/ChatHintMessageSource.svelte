<script lang="ts">
  import type { CitedMessage } from "$lib/components/circleChat/types";
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import { m } from "@reintersect/copy/messages";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";

  interface Props {
    message: CitedMessage | null;
  }

  const { message }: Props = $props();

  const snippet = $derived(message?.snippet.trim() ?? "");
</script>

{#if message}
  <span class="flex h-5 items-center justify-center" aria-hidden="true">
    <ActorAvatar identity={message.author.identity} sizes="16px" class="size-4" />
  </span>
  <span class="flex h-5 min-w-0 items-center gap-1.5" data-chat-hint-message="resolved">
    <span class="sr-only">
      {m.circle_chat_machine_hint_source_message_from({ name: message.author.name })}
    </span>
    <span class="shrink-0 font-medium" aria-hidden="true">{message.author.shortName}</span>
    {#if snippet}
      <span class="min-w-0 truncate" data-chat-hint-snippet="">{snippet}</span>
    {/if}
  </span>
{:else}
  <span class="flex h-5 items-center justify-center" aria-hidden="true">
    <MessageCircle class="size-3.5" />
  </span>
  <span class="flex h-5 min-w-0 items-center" data-chat-hint-message="fallback">
    <span class="truncate">{m.circle_chat_machine_hint_source_message()}</span>
  </span>
{/if}
