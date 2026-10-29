<script lang="ts">
  import type { StoryGate } from "@reintersect/effect/schema";
  import type { TiptapController } from "@reintersect/tiptap-svelte";
  import type { JSONContent } from "@tiptap/core";
  import type { StoryRunBarRun } from "./runBarState";
  import StoryPassageReactions from "./StoryPassageReactions.svelte";
  import StoryRunBar from "./StoryRunBar.svelte";
  import StoryTypingContext from "./StoryTypingContext.svelte";

  interface Props {
    controller: TiptapController | null;
    live: boolean;
    staticLayer: HTMLElement | null;
    content: JSONContent;
    storyId: string;
    audienceGate: StoryGate | null;
    runs: ReadonlyArray<StoryRunBarRun>;
    quiet?: boolean;
    onorphanedchange?: (anchorKeys: ReadonlySet<string>) => void;
  }

  const {
    controller,
    live,
    staticLayer,
    content,
    storyId,
    audienceGate,
    runs,
    quiet = false,
    onorphanedchange,
  }: Props = $props();

  const editor = $derived(live && controller?.isAttached ? controller.editor : null);
  const focused = $derived(editor !== null && (controller?.isFocused ?? false));
</script>

<StoryRunBar {editor} {runs} />

<StoryPassageReactions
  {editor}
  staticLayer={live ? null : staticLayer}
  {content}
  {storyId}
  {onorphanedchange}
/>

<StoryTypingContext {editor} focused={focused && !quiet} {audienceGate} />
