<script lang="ts">
  import type { CustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import type { StreamdownProps } from "svelte-streamdown";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import AgentMarkdown from "./AgentMarkdown.svelte";

  interface Props {
    content: string;
    customEmoji: CustomEmojiAdapter;
    animation?: StreamdownProps["animation"];
    streaming?: boolean;
  }

  const { content, customEmoji, animation, streaming }: Props = $props();

  setIsPhoneContext();
  untrack(() => setCustomEmojiAdapter(customEmoji));
</script>

<Tooltip.Provider delayDuration={0}>
  <div class="bg-background mx-auto max-w-2xl rounded-xl p-4">
    <AgentMarkdown {content} {animation} {streaming} />
  </div>
</Tooltip.Provider>
