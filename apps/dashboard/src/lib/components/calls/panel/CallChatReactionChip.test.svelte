<script lang="ts">
  import type { CallChatCustomEmoji } from "@reintersect/effect/schema";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { GuestCustomEmojiAdapter } from "$lib/components/calls/guest/guestCustomEmojiAdapter.svelte";
  import CallChatReactionChip from "./CallChatReactionChip.svelte";

  interface Props {
    emoji: string;
    legend: readonly CallChatCustomEmoji[];
    onToggle?: (emoji: string) => void;
  }

  const { emoji, legend, onToggle }: Props = $props();

  setCustomEmojiAdapter(new GuestCustomEmojiAdapter(() => [{ customEmoji: legend }]));
</script>

<CallChatReactionChip {emoji} count={2} mine={false} {onToggle} />
