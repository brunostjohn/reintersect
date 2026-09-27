<script lang="ts">
  import type { Snippet } from "svelte";
  import { InteractiveCodeBlock } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";

  interface Props {
    initialContent: string;
    file?: { name: string; size: string };
    actions?: Snippet;
  }

  const { initialContent, file, actions }: Props = $props();

  setIsPhoneContext();

  let content = $state(untrack(() => initialContent));

  export const setContent = (next: string) => {
    content = next;
  };
</script>

<Tooltip.Provider delayDuration={0}>
  <InteractiveCodeBlock language="typescript" {content} {file} {actions} />
</Tooltip.Provider>
