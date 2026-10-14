<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import { provideMessageReferenceHost } from "./chatReferenceHosts.svelte";

  interface Props {
    messageId: string;
    content: JSONContent | null;
    live: boolean;
    children: Snippet;
  }

  const { messageId, content, live, children }: Props = $props();

  provideMessageReferenceHost({
    messageId: () => messageId,
    content: () => content,
    live: () => live,
  });
</script>

{@render children()}
