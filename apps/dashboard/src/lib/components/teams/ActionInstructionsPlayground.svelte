<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { createTiptap } from "@reintersect/tiptap-svelte";
  import { untrack } from "svelte";
  import ActionInstructions from "./ActionInstructions.svelte";

  interface Props {
    populated?: boolean;
  }

  const { populated = false }: Props = $props();

  const controller = createTiptap({
    type: "resolutionNote",
    editorLabel: m.circles_action_instructions_label(),
    placeholder: m.circles_execute_note_placeholder(),
    autofocus: false,
    content: untrack(() => populated)
      ? {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Keep the existing deadline." }] },
          ],
        }
      : undefined,
  });
</script>

<div class="w-full max-w-lg p-6">
  <ActionInstructions {controller} initiallyOpen={populated} />
</div>
