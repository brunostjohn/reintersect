<script lang="ts">
  import type { Snippet } from "svelte";
  import type { FragmentMessage } from "./content";
  import ConversationTag from "$lib/components/replica/chat/ConversationTag.svelte";
  import { CONVERSATIONS } from "$lib/story/fixtures";

  interface Props {
    name: string;
    message: FragmentMessage;
    avatar: Snippet;
    showTag?: boolean;
  }

  const { name, message, avatar, showTag = true }: Props = $props();
</script>

<div class="relative isolate">
  <div class="block px-4 pb-0.5 pt-2">
    <div class="flex gap-3">
      <div class="relative w-8 shrink-0">{@render avatar()}</div>
      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-2">
          <p class="truncate text-sm font-semibold leading-5">{name}</p>
          <span class="inline-flex shrink-0 items-center gap-2 whitespace-nowrap">
            <p class="shrink-0 text-[0.65rem] leading-none text-muted-foreground">
              <time>{message.time}</time>
            </p>
          </span>
          {#if showTag}
            <ConversationTag
              messageId={message.id}
              title={CONVERSATIONS[message.conversation].title}
              phase={message.phase}
              placement="header"
              progress={1}
            />
          {/if}
        </div>
        <div class="min-w-0 break-words text-base text-foreground">
          <p class="leading-[1.5]">{message.text}</p>
        </div>
      </div>
    </div>
  </div>
</div>
