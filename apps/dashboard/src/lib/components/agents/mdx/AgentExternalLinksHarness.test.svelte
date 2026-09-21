<script lang="ts">
  import { setRichContentInteractive } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import Harness from "./AgentMdxHarness.test.svelte";

  interface Props {
    content: string;
    interactive?: boolean;
  }

  const { content, interactive = true }: Props = $props();

  setIsPhoneContext();
  setRichContentInteractive(() => interactive);
</script>

<Harness {content} />
