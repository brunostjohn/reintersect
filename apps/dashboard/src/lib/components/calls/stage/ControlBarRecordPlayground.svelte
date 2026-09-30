<script lang="ts">
  import type { Snippet } from "svelte";
  import { provideOnTheRecord } from "./live";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  provideOnTheRecord({
    enabled: () => true,
    transcript: () => [],
    target: () => ({
      callId: "call-story",
      postId: "post-story",
      timelineOriginMs: null,
      actions: { postToConversation: () => Promise.resolve(true) },
    }),
    dropInChat: () => Promise.resolve(true),
  });
</script>

{@render children()}
