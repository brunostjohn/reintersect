<script lang="ts">
  import type { StoryGate } from "@reintersect/effect/schema";
  import type { Editor } from "@tiptap/core";
  import { useGateContext, useStoryEditorAdapter } from "@reintersect/tiptap-svelte";
  import StoryTypingLine from "./StoryTypingLine.svelte";

  interface Props {
    editor: Editor | null;
    focused: boolean;
    audienceGate: StoryGate | null;
  }

  const { editor, focused, audienceGate }: Props = $props();

  const adapter = useStoryEditorAdapter();
  const context = useGateContext(() => editor);

  const gate = $derived(context.gate ?? audienceGate);
</script>

<StoryTypingLine
  {gate}
  visible={focused && editor !== null}
  workspaceName={adapter?.audienceLabel ?? ""}
/>
