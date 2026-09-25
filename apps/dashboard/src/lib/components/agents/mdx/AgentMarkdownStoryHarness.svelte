<script lang="ts">
  import type { CustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { untrack } from "svelte";
  import AgentMarkdown from "./AgentMarkdown.svelte";

  interface Props {
    content: string;
    customEmoji: CustomEmojiAdapter;
  }

  const { content, customEmoji }: Props = $props();

  untrack(() => setCustomEmojiAdapter(customEmoji));
</script>

<div class="bg-background mx-auto max-w-2xl rounded-xl p-4">
  <AgentMarkdown {content} />
</div>
