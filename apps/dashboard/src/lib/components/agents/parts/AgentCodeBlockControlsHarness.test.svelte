<script lang="ts">
  import { InteractiveCodeBlock } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";

  interface Props {
    initialContent: string;
  }

  const { initialContent }: Props = $props();

  setIsPhoneContext();

  let content = $state(untrack(() => initialContent));

  export const setContent = (next: string) => {
    content = next;
  };
</script>

<Tooltip.Provider delayDuration={0}>
  <InteractiveCodeBlock language="typescript" {content} />
</Tooltip.Provider>
