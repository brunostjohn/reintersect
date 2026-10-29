<script lang="ts">
  import { MessageRunAttrsSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
  import { Option, Schema } from "effect";
  import { useStoryEditorAdapter } from "#svelte/nodes/story/adapter.ts";
  import { STORY_MESSAGE_RUN_CLASS } from "#svelte/nodes/story/visual.ts";

  interface Props {
    attrs?: unknown;
  }

  const { attrs }: Props = $props();

  const adapter = useStoryEditorAdapter();

  const runAttrs = $derived(
    Option.getOrNull(Schema.decodeUnknownOption(MessageRunAttrsSchema)(attrs)),
  );
  const MessageRun = $derived(adapter?.messageRun);
</script>

{#if MessageRun && runAttrs}
  <div
    class={STORY_MESSAGE_RUN_CLASS}
    contenteditable="false"
    data-story-message-run=""
    data-anchor-skip=""
    data-rei-copy-ignore
  >
    <MessageRun attrs={runAttrs} />
  </div>
{/if}
