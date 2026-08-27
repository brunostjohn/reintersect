<script lang="ts">
  import type { ComposerSend } from "$lib/components/agents/hooks/useComposerSend.svelte";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { untrack } from "svelte";
  import AgentMarkdown from "./AgentMarkdown.svelte";
  import { setComposerSendContext } from "./composerSendContext";

  interface Props {
    content: string;
    composerSend?: ComposerSend;
  }

  const { content, composerSend }: Props = $props();

  setMentionAdapter({
    search: () => Promise.resolve([]),
    imageResolver: () => undefined,
  });

  untrack(() => {
    if (composerSend !== undefined) {
      setComposerSendContext(composerSend);
    }
  });
</script>

<AgentMarkdown {content} />
