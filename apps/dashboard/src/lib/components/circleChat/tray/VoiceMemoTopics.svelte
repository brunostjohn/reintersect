<script lang="ts">
  import type { VoiceTopicLinkView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import VoiceMemoTopicLink from "./VoiceMemoTopicLink.svelte";

  interface Props {
    topics: ReadonlyArray<VoiceTopicLinkView>;
    class?: string;
  }

  const { topics, class: className }: Props = $props();
</script>

<p
  class={cn(
    "flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] leading-5 text-muted-foreground",
    className,
  )}
>
  <span>{m.voice_memos_also_in()}</span>
  {#each topics as topic, index (topic.postId)}
    <span class="inline-flex min-w-0 max-w-full items-center gap-x-1.5" data-voice-topic="">
      <VoiceMemoTopicLink {topic} />
      {#if index < topics.length - 1}
        <span aria-hidden="true">·</span>
      {/if}
    </span>
  {/each}
</p>
