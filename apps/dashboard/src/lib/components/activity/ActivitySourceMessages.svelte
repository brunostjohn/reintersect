<script lang="ts">
  import type { ActivitySourceMessage } from "./activitySource";
  import { MaybeStaticContent, READ_ONLY_COMPACT_CONFIG } from "@reintersect/tiptap-svelte";
  import { REPLY_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import { cn } from "@reintersect/ui";
  import ChatTimestamp from "$lib/components/circleChat/chat/ChatTimestamp.svelte";
  import { REPLY_TARGET_CLASS } from "$lib/components/circleChat/chat/chatRowHighlight";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";

  interface Props {
    messages: ReadonlyArray<ActivitySourceMessage>;
    highlightId?: string | null;
  }

  const { messages, highlightId = null }: Props = $props();
</script>

<ol class="-mx-2 flex flex-col" data-cta-source-messages="">
  {#each messages as message (message.id)}
    {@const highlighted = message.id === highlightId}
    <li
      class={cn("flex gap-3 rounded-md px-2 pb-1 pt-2", highlighted && REPLY_TARGET_CLASS)}
      data-cta-source-message={message.id}
      data-highlighted={highlighted ? "" : undefined}
      aria-current={highlighted ? "true" : undefined}
    >
      <ActorAvatar identity={message.identity} sizes="32px" class="size-8 shrink-0" />
      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-2">
          <p class="truncate text-sm font-semibold leading-5">{message.name}</p>
          <ChatTimestamp time={message.at} live={false} class="shrink-0" />
        </div>
        <MaybeStaticContent
          content={message.content}
          memoKey={message.memoKey}
          type="comments"
          config={READ_ONLY_COMPACT_CONFIG}
          imageColumn={REPLY_IMAGE_COLUMN}
          class="min-w-0 break-words text-base"
        />
      </div>
    </li>
  {/each}
</ol>
