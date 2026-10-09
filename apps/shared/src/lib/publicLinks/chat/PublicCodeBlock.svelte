<script lang="ts">
  import type { StreamdownToken } from "svelte-streamdown";
  import InteractiveCodeBlock from "@reintersect/tiptap-svelte/components/InteractiveCodeBlock";

  type CodeToken = Extract<StreamdownToken, { type: "code" }>;

  interface Props {
    token: CodeToken;
    id: string;
  }

  const { token }: Props = $props();

  const language = $derived(token.lang?.trim().split(/\s+/)[0]?.toLowerCase() || null);
</script>

<InteractiveCodeBlock {language} content={token.text} />
