<script lang="ts">
  import type { VoiceTopicLinkView } from "./types";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";

  interface Props {
    topic: VoiceTopicLinkView;
  }

  const { topic }: Props = $props();

  const interaction = useChatInteraction();
</script>

<button
  type="button"
  class="min-w-0 max-w-full truncate rounded-sm text-foreground/80 underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
  onclick={() => interaction.openConversation(topic.postId, "voice_memo_topic")}
  {@attach interaction.paneIntent?.attach({ postId: topic.postId })}
>
  {topic.title}
</button>
