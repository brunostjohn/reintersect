<script lang="ts">
  import type { PersonId, StoryMessage } from "$lib/story/types";
  import AgentChip from "$lib/components/replica/base/AgentChip.svelte";
  import AuthorAvatar from "$lib/components/replica/base/AuthorAvatar.svelte";
  import { authorName } from "$lib/components/replica/chat/entries";
  import MessageBody from "$lib/components/replica/chat/MessageBody.svelte";
  import Reactions from "$lib/components/replica/chat/Reactions.svelte";
  import ReplyLine from "$lib/components/replica/chat/ReplyLine.svelte";
  import { reactionDisplays } from "$lib/story/hero-history";

  interface Props {
    message: StoryMessage;
    grouped: boolean;
    viewer: PersonId;
  }

  const { message, grouped, viewer }: Props = $props();

  const reactions = $derived(reactionDisplays(message.reactions));
</script>

<div class={["block px-4 pb-0.5", grouped ? "pt-0.5" : "pt-2"]} data-pane-message={message.id}>
  {#if message.replyTo}
    <ReplyLine replyTo={message.replyTo} compact />
  {/if}

  <div class="flex gap-3">
    <div class="w-8 shrink-0">
      {#if !grouped}
        <AuthorAvatar author={message.author} size={32} />
      {/if}
    </div>

    <div class="min-w-0 flex-1">
      {#if !grouped}
        <div class="flex min-w-0 items-center gap-2">
          <p class="truncate text-sm font-semibold leading-5">{authorName(message.author)}</p>
          {#if message.author.kind === "reintersect"}
            <AgentChip />
          {/if}
          <p class="shrink-0 text-[0.65rem] leading-none text-muted-foreground sm:text-xs">
            {message.time}
          </p>
        </div>
      {/if}

      <MessageBody {message} {viewer} />

      {#if reactions.length > 0}
        <Reactions {reactions} />
      {/if}
    </div>
  </div>
</div>
